import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createNetworkStatus } from "../src/index.js";

function setNavigatorOnLine(value: boolean): void {
  Object.defineProperty(window.navigator, "onLine", {
    configurable: true,
    get: () => value,
  });
}

describe("createNetworkStatus", () => {
  beforeEach(() => {
    setNavigatorOnLine(true);
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    setNavigatorOnLine(true);
  });

  it("reads initial online state accurately", () => {
    setNavigatorOnLine(true);
    const monitor = createNetworkStatus();

    expect(monitor.getState()).toEqual({
      online: true,
      status: "online",
      supported: true,
      lastCheckedAt: null,
      lastError: null,
      statusCode: null,
    });
    expect(Object.isFrozen(monitor.getState())).toBe(true);

    monitor.destroy();
  });

  it("reads initial offline state accurately", () => {
    setNavigatorOnLine(false);
    const monitor = createNetworkStatus();

    expect(monitor.getState()).toEqual({
      online: false,
      status: "offline",
      supported: true,
      lastCheckedAt: null,
      lastError: null,
      statusCode: null,
    });

    monitor.destroy();
  });

  it("updates state on offline and online window events", () => {
    setNavigatorOnLine(true);
    const monitor = createNetworkStatus();
    const seen: Array<{ online: boolean | null; status: string }> = [];

    monitor.subscribe((state) => {
      seen.push({ online: state.online, status: state.status });
    });

    window.dispatchEvent(new Event("offline"));
    expect(monitor.getState().online).toBe(false);
    expect(monitor.getState().status).toBe("offline");

    // Duplicate offline event should not emit redundant notification
    window.dispatchEvent(new Event("offline"));

    window.dispatchEvent(new Event("online"));
    expect(monitor.getState().online).toBe(true);
    expect(monitor.getState().status).toBe("online");

    expect(seen).toEqual([
      { online: false, status: "offline" },
      { online: true, status: "online" },
    ]);

    monitor.destroy();
  });

  it("supports multiple subscribers and individual unsubscribe", () => {
    const monitor = createNetworkStatus();
    const listenerA = vi.fn();
    const listenerB = vi.fn();

    const unsubA = monitor.subscribe(listenerA);
    const unsubB = monitor.subscribe(listenerB);

    window.dispatchEvent(new Event("offline"));
    expect(listenerA).toHaveBeenCalledTimes(1);
    expect(listenerB).toHaveBeenCalledTimes(1);

    unsubA();
    window.dispatchEvent(new Event("online"));
    expect(listenerA).toHaveBeenCalledTimes(1);
    expect(listenerB).toHaveBeenCalledTimes(2);

    unsubB();
    window.dispatchEvent(new Event("offline"));
    expect(listenerB).toHaveBeenCalledTimes(2);

    monitor.destroy();
  });

  it("cleans up listeners, subscribers, and is idempotent on destroy()", () => {
    const removeSpy = vi.spyOn(window, "removeEventListener");
    const monitor = createNetworkStatus();
    const listener = vi.fn();
    monitor.subscribe(listener);

    monitor.destroy();
    const removeCountAfterFirstDestroy = removeSpy.mock.calls.length;

    expect(removeSpy).toHaveBeenCalledWith("online", expect.any(Function));
    expect(removeSpy).toHaveBeenCalledWith("offline", expect.any(Function));

    // Events after destroy must not notify
    window.dispatchEvent(new Event("offline"));
    expect(listener).not.toHaveBeenCalled();

    // Calling destroy again is a no-op
    monitor.destroy();
    expect(removeSpy.mock.calls.length).toBe(removeCountAfterFirstDestroy);

    // Subscribing after destroy returns a no-op
    const postDestroyListener = vi.fn();
    const unsub = monitor.subscribe(postDestroyListener);
    window.dispatchEvent(new Event("online"));
    expect(postDestroyListener).not.toHaveBeenCalled();
    expect(() => unsub()).not.toThrow();
  });

  it("makes no network requests automatically unless pollInterval is configured", () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn();
    const monitor = createNetworkStatus({
      endpoint: { url: "https://api.example.com/health", fetch: fetchMock },
    });

    vi.advanceTimersByTime(60_000);
    expect(fetchMock).not.toHaveBeenCalled();

    monitor.destroy();
  });

  it("supports opt-in periodic polling and stops polling on destroy()", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    const monitor = createNetworkStatus({
      endpoint: { url: "https://api.example.com/health", fetch: fetchMock },
      pollInterval: 1000,
    });

    await vi.advanceTimersByTimeAsync(2500);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(monitor.getState().status).toBe("reachable");
    expect(monitor.getState().statusCode).toBe(204);

    monitor.destroy();
    await vi.advanceTimersByTimeAsync(5000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("throws when check() is called without a url (no hard-coded servers)", async () => {
    const monitor = createNetworkStatus();
    await expect(monitor.check()).rejects.toThrow(TypeError);
    await expect(monitor.check({ url: "   " })).rejects.toThrow(TypeError);
    monitor.destroy();
  });

  it("transitions through checking -> reachable and checking -> unreachable", async () => {
    const monitor = createNetworkStatus();
    const statuses: string[] = [];
    monitor.subscribe((s) => statuses.push(s.status));

    const fetchOk = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    const okResult = await monitor.check({
      url: "https://api.example.com/health",
      fetch: fetchOk,
    });

    expect(okResult.reachable).toBe(true);
    expect(okResult.statusCode).toBe(200);
    expect(monitor.getState().status).toBe("reachable");
    expect(monitor.getState().lastCheckedAt).toBe(okResult.checkedAt);
    expect(monitor.getState().lastError).toBeNull();
    expect(monitor.getState().statusCode).toBe(200);

    const fetchFail = vi.fn().mockResolvedValue(new Response(null, { status: 503 }));
    const failResult = await monitor.check({
      url: "https://api.example.com/health",
      fetch: fetchFail,
    });

    expect(failResult.reachable).toBe(false);
    expect(failResult.reason).toBe("http_error");
    expect(monitor.getState().status).toBe("unreachable");
    expect(monitor.getState().statusCode).toBe(503);
    expect(monitor.getState().lastError).toBe("Endpoint returned HTTP 503");
    expect(statuses).toEqual(["checking", "reachable", "checking", "unreachable"]);

    monitor.destroy();
  });

  it("aborts in-flight check on destroy() without updating state", async () => {
    const monitor = createNetworkStatus();
    const listener = vi.fn();
    monitor.subscribe(listener);

    let capturedSignal: AbortSignal | undefined;
    const hangingFetch = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) => {
        capturedSignal = init?.signal ?? undefined;
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        });
      }
    );

    const checkPromise = monitor.check({
      url: "https://api.example.com/health",
      fetch: hangingFetch,
    });

    expect(monitor.getState().status).toBe("checking");
    listener.mockClear();

    monitor.destroy();
    const result = await checkPromise;

    expect(capturedSignal?.aborted).toBe(true);
    expect(result.aborted).toBe(true);
    expect(result.reachable).toBe(false);
    expect(result.reason).toBe("aborted");
    expect(listener).not.toHaveBeenCalled();
  });

  it("reverts checking state when caller aborts request", async () => {
    setNavigatorOnLine(true);
    const monitor = createNetworkStatus();
    const callerController = new AbortController();

    const hangingFetch = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        })
    );

    const checkPromise = monitor.check({
      url: "https://api.example.com/health",
      signal: callerController.signal,
      fetch: hangingFetch,
    });

    expect(monitor.getState().status).toBe("checking");
    callerController.abort();

    const result = await checkPromise;
    expect(result.aborted).toBe(true);
    expect(result.reason).toBe("aborted");
    expect(monitor.getState().status).toBe("online");
    expect(monitor.getState().lastError).toBeNull();

    monitor.destroy();
  });

  it("prevents slower earlier checks from overwriting newer check results", async () => {
    const monitor = createNetworkStatus();

    let resolveFirst!: (res: Response) => void;
    let resolveSecond!: (res: Response) => void;

    const firstFetch = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFirst = resolve;
        })
    );
    const secondFetch = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveSecond = resolve;
        })
    );

    const firstCheck = monitor.check({
      url: "https://api.example.com/slow",
      fetch: firstFetch,
    });
    const secondCheck = monitor.check({
      url: "https://api.example.com/fast",
      fetch: secondFetch,
    });

    resolveSecond(new Response(null, { status: 200 }));
    await secondCheck;
    expect(monitor.getState().status).toBe("reachable");
    expect(monitor.getState().statusCode).toBe(200);

    resolveFirst(new Response(null, { status: 500 }));
    await firstCheck;
    expect(monitor.getState().status).toBe("reachable");
    expect(monitor.getState().statusCode).toBe(200);

    monitor.destroy();
  });

  it("prevents slower earlier 200 response from overwriting newer 500 failure", async () => {
    const monitor = createNetworkStatus();

    let resolveFirst!: (res: Response) => void;
    let resolveSecond!: (res: Response) => void;

    const firstCheck = monitor.check({
      url: "https://api.example.com/slow-ok",
      fetch: vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveFirst = resolve;
          })
      ),
    });
    const secondCheck = monitor.check({
      url: "https://api.example.com/fast-fail",
      fetch: vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveSecond = resolve;
          })
      ),
    });

    resolveSecond(new Response(null, { status: 500 }));
    await secondCheck;
    expect(monitor.getState().status).toBe("unreachable");
    expect(monitor.getState().statusCode).toBe(500);

    resolveFirst(new Response(null, { status: 200 }));
    await firstCheck;
    expect(monitor.getState().status).toBe("unreachable");
    expect(monitor.getState().statusCode).toBe(500);

    monitor.destroy();
  });

  it("does not let an in-flight check overwrite a newer offline event", async () => {
    const monitor = createNetworkStatus();

    let resolveFetch!: (res: Response) => void;
    const checkPromise = monitor.check({
      url: "https://api.example.com/health",
      fetch: vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveFetch = resolve;
          })
      ),
    });

    expect(monitor.getState().status).toBe("checking");

    window.dispatchEvent(new Event("offline"));
    expect(monitor.getState().online).toBe(false);
    expect(monitor.getState().status).toBe("offline");

    resolveFetch(new Response(null, { status: 200 }));
    const result = await checkPromise;

    expect(result.reachable).toBe(true);
    expect(monitor.getState().online).toBe(false);
    expect(monitor.getState().status).toBe("offline");
    expect(monitor.getState().statusCode).toBeNull();

    monitor.destroy();
  });

  it("does not let a pre-aborted check clobber an active in-flight check", async () => {
    const monitor = createNetworkStatus();
    let resolveActive!: (res: Response) => void;

    const activeCheck = monitor.check({
      url: "https://api.example.com/active",
      fetch: vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveActive = resolve;
          })
      ),
    });
    expect(monitor.getState().status).toBe("checking");

    const preAborted = new AbortController();
    preAborted.abort();
    const fetchNeverCalled = vi.fn();

    const abortedResult = await monitor.check({
      url: "https://api.example.com/aborted",
      signal: preAborted.signal,
      fetch: fetchNeverCalled,
    });

    expect(abortedResult.aborted).toBe(true);
    expect(fetchNeverCalled).not.toHaveBeenCalled();
    expect(monitor.getState().status).toBe("checking");

    resolveActive(new Response(null, { status: 200 }));
    await activeCheck;
    expect(monitor.getState().status).toBe("reachable");
    expect(monitor.getState().statusCode).toBe(200);

    monitor.destroy();
  });

  it("reverts checking state when checkEndpoint rejects due to invalid timeout", async () => {
    const monitor = createNetworkStatus();

    await expect(
      monitor.check({
        url: "https://api.example.com/health",
        timeout: -10,
        fetch: vi.fn(),
      })
    ).rejects.toThrow(RangeError);

    expect(monitor.getState().status).toBe("online");
    monitor.destroy();
  });

  it("isolates throwing subscribers so other subscribers still receive updates", async () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const monitor = createNetworkStatus();

    const before = vi.fn();
    const throwing = vi.fn(() => {
      throw new Error("subscriber boom");
    });
    const after = vi.fn();

    monitor.subscribe(before);
    monitor.subscribe(throwing);
    monitor.subscribe(after);

    expect(() => window.dispatchEvent(new Event("offline"))).not.toThrow();
    expect(before).toHaveBeenCalledTimes(1);
    expect(throwing).toHaveBeenCalledTimes(1);
    expect(after).toHaveBeenCalledTimes(1);
    expect(consoleErrorSpy).toHaveBeenCalled();

    const fetchOk = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 200 }));
    const result = await monitor.check({
      url: "https://api.example.com/health",
      fetch: fetchOk,
    });
    expect(result.reachable).toBe(true);
    expect(monitor.getState().status).toBe("reachable");
    expect(after).toHaveBeenCalledTimes(3);

    monitor.destroy();
  });

  it("deduplicates repeated subscribe() and makes unsubscribe() idempotent", () => {
    const monitor = createNetworkStatus();
    const listener = vi.fn();

    const unsub1 = monitor.subscribe(listener);
    const unsub2 = monitor.subscribe(listener);

    window.dispatchEvent(new Event("offline"));
    expect(listener).toHaveBeenCalledTimes(1);

    unsub1();
    unsub1();
    unsub2();
    window.dispatchEvent(new Event("online"));
    expect(listener).toHaveBeenCalledTimes(1);

    monitor.destroy();
  });

  it("ignores non-positive or non-finite pollInterval values", () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn();

    for (const pollInterval of [0, -100, Number.NaN, Number.POSITIVE_INFINITY]) {
      const monitor = createNetworkStatus({
        endpoint: { url: "https://api.example.com/health", fetch: fetchMock },
        pollInterval,
      });
      vi.advanceTimersByTime(10_000);
      monitor.destroy();
    }

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("handles destroy() while check() ignores AbortSignal without updating state", async () => {
    const monitor = createNetworkStatus();
    let resolveFetch!: (res: Response) => void;

    const checkPromise = monitor.check({
      url: "https://api.example.com/health",
      fetch: vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveFetch = resolve;
          })
      ),
    });

    monitor.destroy();
    resolveFetch(new Response(null, { status: 200 }));
    const result = await checkPromise;

    expect(result.aborted).toBe(true);
    expect(result.reachable).toBe(false);
    expect(result.reason).toBe("aborted");
    expect(monitor.getState().status).toBe("checking");
  });
});
