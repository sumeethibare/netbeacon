import { afterEach, describe, expect, it, vi } from "vitest";
import { checkEndpoint } from "../src/index.js";

describe("checkEndpoint", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("requires a caller-provided non-empty url", async () => {
    await expect(
      // @ts-expect-error testing runtime guard
      checkEndpoint({})
    ).rejects.toThrow(TypeError);
    await expect(checkEndpoint({ url: "" })).rejects.toThrow(TypeError);
    await expect(checkEndpoint({ url: "   " })).rejects.toThrow(TypeError);
  });

  it("returns reachable: true for 2xx and 3xx responses using HEAD by default", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 200 }));

    const result = await checkEndpoint({
      url: "https://service.example.com/health",
      fetch: fetchMock,
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "https://service.example.com/health",
      expect.objectContaining({
        method: "HEAD",
        cache: "no-store",
        signal: expect.any(AbortSignal),
      })
    );
    expect(result).toMatchObject({
      reachable: true,
      statusCode: 200,
      error: null,
      reason: "ok",
      aborted: false,
      timedOut: false,
    });
    expect(typeof result.checkedAt).toBe("number");
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it("supports custom method, headers, and validateStatus", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 401 }));

    const result = await checkEndpoint({
      url: "https://service.example.com/private",
      method: "GET",
      headers: { "X-Health-Check": "1" },
      validateStatus: (status) => status === 401 || (status >= 200 && status < 300),
      fetch: fetchMock,
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "https://service.example.com/private",
      expect.objectContaining({
        method: "GET",
        headers: { "X-Health-Check": "1" },
      })
    );
    expect(result.reachable).toBe(true);
    expect(result.statusCode).toBe(401);
    expect(result.reason).toBe("ok");
  });

  it("returns reachable: false with reason http_error on non-matching status", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 500 }));

    const result = await checkEndpoint({
      url: "https://service.example.com/health",
      fetch: fetchMock,
    });

    expect(result).toMatchObject({
      reachable: false,
      statusCode: 500,
      error: "Endpoint returned HTTP 500",
      reason: "http_error",
      aborted: false,
      timedOut: false,
    });
  });

  it("returns network_error when fetch rejects", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValue(new TypeError("Failed to fetch"));

    const result = await checkEndpoint({
      url: "https://service.example.com/health",
      fetch: fetchMock,
    });

    expect(result).toMatchObject({
      reachable: false,
      statusCode: null,
      error: "Failed to fetch",
      reason: "network_error",
      aborted: false,
      timedOut: false,
    });
  });

  it("returns timeout result when request exceeds timeout", async () => {
    vi.useFakeTimers();

    const fetchMock = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        })
    );

    const promise = checkEndpoint({
      url: "https://service.example.com/slow",
      timeout: 250,
      fetch: fetchMock,
    });

    await vi.advanceTimersByTimeAsync(250);
    const result = await promise;

    expect(result).toMatchObject({
      reachable: false,
      statusCode: null,
      error: "Request timed out after 250ms",
      reason: "timeout",
      aborted: false,
      timedOut: true,
    });
  });

  it("handles caller-aborted requests cleanly", async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        })
    );

    const promise = checkEndpoint({
      url: "https://service.example.com/health",
      signal: controller.signal,
      fetch: fetchMock,
    });

    controller.abort();
    const result = await promise;

    expect(result).toMatchObject({
      reachable: false,
      statusCode: null,
      error: "Request aborted",
      reason: "aborted",
      aborted: true,
      timedOut: false,
    });
  });

  it("handles already-aborted signal without calling fetch", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchMock = vi.fn();

    const result = await checkEndpoint({
      url: "https://service.example.com/health",
      signal: controller.signal,
      fetch: fetchMock,
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      reachable: false,
      aborted: true,
      timedOut: false,
      reason: "aborted",
    });
  });

  it("returns unsupported when fetch is unavailable", async () => {
    const originalFetch = globalThis.fetch;
    Object.defineProperty(globalThis, "fetch", {
      configurable: true,
      writable: true,
      value: undefined,
    });

    try {
      const result = await checkEndpoint({
        url: "https://service.example.com/health",
      });
      expect(result).toMatchObject({
        reachable: false,
        statusCode: null,
        reason: "unsupported",
        aborted: false,
        timedOut: false,
      });
    } finally {
      Object.defineProperty(globalThis, "fetch", {
        configurable: true,
        writable: true,
        value: originalFetch,
      });
    }
  });

  it("throws RangeError for invalid timeout values (0, negative, NaN, Infinity)", async () => {
    const fetchMock = vi.fn();

    for (const invalidTimeout of [0, -1, -500, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expect(
        checkEndpoint({
          url: "https://service.example.com/health",
          timeout: invalidTimeout,
          fetch: fetchMock,
        })
      ).rejects.toThrow(RangeError);
    }

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("handles non-Error rejections from fetch including null-prototype objects", async () => {
    const stringReject = vi.fn().mockRejectedValue("plain failure");
    const stringResult = await checkEndpoint({
      url: "https://service.example.com/health",
      fetch: stringReject,
    });
    expect(stringResult).toMatchObject({
      reachable: false,
      statusCode: null,
      error: "plain failure",
      reason: "network_error",
    });

    const nullProto = Object.create(null);
    const nullProtoReject = vi.fn().mockRejectedValue(nullProto);
    const nullProtoResult = await checkEndpoint({
      url: "https://service.example.com/health",
      fetch: nullProtoReject,
    });
    expect(nullProtoResult).toMatchObject({
      reachable: false,
      statusCode: null,
      error: "Network request failed",
      reason: "network_error",
    });
  });

  it("always clears timeout timer in finally on success and failure", async () => {
    vi.useFakeTimers();
    const clearTimeoutSpy = vi.spyOn(globalThis, "clearTimeout");

    const okFetch = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 200 }));
    await checkEndpoint({
      url: "https://service.example.com/health",
      timeout: 5000,
      fetch: okFetch,
    });
    expect(clearTimeoutSpy).toHaveBeenCalledTimes(1);

    const failFetch = vi.fn().mockRejectedValue(new Error("boom"));
    await checkEndpoint({
      url: "https://service.example.com/health",
      timeout: 5000,
      fetch: failFetch,
    });
    expect(clearTimeoutSpy).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });
});
