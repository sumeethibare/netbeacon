import type {
  EndpointCheckOptions,
  EndpointCheckResult,
} from "../core/types.js";

export const DEFAULT_CHECK_TIMEOUT_MS = 5000;
export const DEFAULT_CHECK_METHOD = "HEAD";

export function defaultValidateStatus(status: number): boolean {
  return status >= 200 && status < 400;
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    return err.message || "Network request failed";
  }
  if (typeof err === "string") {
    return err || "Network request failed";
  }
  try {
    return String(err) || "Network request failed";
  } catch {
    return "Network request failed";
  }
}

function createAbortResult(
  startedAt: number,
  checkedAt: number,
  message = "Request aborted"
): EndpointCheckResult {
  return Object.freeze({
    reachable: false,
    statusCode: null,
    checkedAt,
    durationMs: Math.max(0, checkedAt - startedAt),
    error: message,
    reason: "aborted",
    aborted: true,
    timedOut: false,
  });
}

function createTimeoutResult(
  startedAt: number,
  checkedAt: number,
  timeoutMs: number
): EndpointCheckResult {
  return Object.freeze({
    reachable: false,
    statusCode: null,
    checkedAt,
    durationMs: Math.max(0, checkedAt - startedAt),
    error: `Request timed out after ${timeoutMs}ms`,
    reason: "timeout",
    aborted: false,
    timedOut: true,
  });
}

/**
 * Checks whether a caller-provided endpoint URL is reachable using `fetch`.
 *
 * Never sends requests to any hard-coded URL. A failed check indicates only
 * that this specific endpoint could not be reached within the given constraints,
 * not that the entire internet is unavailable.
 */
export async function checkEndpoint(
  options: EndpointCheckOptions
): Promise<EndpointCheckResult> {
  if (
    !options ||
    typeof options.url !== "string" ||
    options.url.trim().length === 0
  ) {
    throw new TypeError("checkEndpoint requires a non-empty url option.");
  }

  const {
    url,
    timeout = DEFAULT_CHECK_TIMEOUT_MS,
    method = DEFAULT_CHECK_METHOD,
    headers,
    signal: externalSignal,
    validateStatus = defaultValidateStatus,
    fetch: customFetch,
  } = options;

  if (
    typeof timeout !== "number" ||
    !Number.isFinite(timeout) ||
    timeout <= 0
  ) {
    throw new RangeError(
      "checkEndpoint timeout must be a positive finite number."
    );
  }

  const startedAt = Date.now();
  const fetchFn =
    customFetch ??
    (typeof globalThis.fetch === "function" ? globalThis.fetch : undefined);

  if (!fetchFn) {
    const checkedAt = Date.now();
    return Object.freeze({
      reachable: false,
      statusCode: null,
      checkedAt,
      durationMs: Math.max(0, checkedAt - startedAt),
      error: "fetch API is not available in this environment",
      reason: "unsupported",
      aborted: false,
      timedOut: false,
    });
  }

  if (externalSignal?.aborted) {
    return createAbortResult(startedAt, Date.now());
  }

  const controller = new AbortController();
  let timedOut = false;
  let abortedByCaller = false;
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  const handleExternalAbort = () => {
    abortedByCaller = true;
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    externalSignal.addEventListener("abort", handleExternalAbort, {
      once: true,
    });
  }

  timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeout);

  try {
    const response = await fetchFn(url, {
      method,
      headers,
      signal: controller.signal,
      cache: "no-store",
    });

    const checkedAt = Date.now();

    if (timedOut) {
      return createTimeoutResult(startedAt, checkedAt, timeout);
    }

    if (abortedByCaller || externalSignal?.aborted || controller.signal.aborted) {
      return createAbortResult(startedAt, checkedAt);
    }

    const statusCode = response.status;
    const isReachable = validateStatus(statusCode);

    return Object.freeze({
      reachable: isReachable,
      statusCode,
      checkedAt,
      durationMs: Math.max(0, checkedAt - startedAt),
      error: isReachable ? null : `Endpoint returned HTTP ${statusCode}`,
      reason: isReachable ? "ok" : "http_error",
      aborted: false,
      timedOut: false,
    });
  } catch (err) {
    const checkedAt = Date.now();

    if (timedOut) {
      return createTimeoutResult(startedAt, checkedAt, timeout);
    }

    if (abortedByCaller || externalSignal?.aborted || controller.signal.aborted) {
      return createAbortResult(startedAt, checkedAt);
    }

    const message = getErrorMessage(err);

    return Object.freeze({
      reachable: false,
      statusCode: null,
      checkedAt,
      durationMs: Math.max(0, checkedAt - startedAt),
      error: message,
      reason: "network_error",
      aborted: false,
      timedOut: false,
    });
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
    if (externalSignal) {
      externalSignal.removeEventListener("abort", handleExternalAbort);
    }
  }
}
