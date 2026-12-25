export type NetworkPhase =
  | "online"
  | "offline"
  | "checking"
  | "reachable"
  | "unreachable"
  | "unknown";

/**
 * Immutable snapshot of connectivity state.
 *
 * Important distinction:
 * - `online` mirrors the browser's `navigator.onLine` hint (or `null` when
 *   unavailable, e.g. during SSR). It is NOT proof that the internet or a
 *   specific API is reachable.
 * - `reachable` / `unreachable` come only from explicit caller-configured
 *   endpoint checks. A failed check does NOT prove the entire internet is down.
 */
export interface NetworkState {
  readonly online: boolean | null;
  readonly status: NetworkPhase;
  readonly supported: boolean;
  readonly lastCheckedAt: number | null;
  readonly lastError: string | null;
  readonly statusCode: number | null;
}

export type NetworkListener = (state: NetworkState) => void;

export interface EndpointCheckOptions {
  /**
   * Caller-provided URL to check. This package never calls hard-coded
   * third-party servers.
   */
  url: string;
  /**
   * Request timeout in milliseconds.
   * @default 5000
   */
  timeout?: number;
  /**
   * HTTP method used for the check.
   * @default "HEAD"
   */
  method?: string;
  /**
   * Optional HTTP headers to include with the request.
   */
  headers?: HeadersInit;
  /**
   * Optional external AbortSignal to cancel the check.
   */
  signal?: AbortSignal;
  /**
   * Predicate deciding whether a received HTTP status counts as reachable.
   * @default (status) => status >= 200 && status < 400
   */
  validateStatus?: (status: number) => boolean;
  /**
   * Optional fetch implementation override (useful for tests or custom runtimes).
   */
  fetch?: typeof globalThis.fetch;
}

export type EndpointCheckReason =
  | "ok"
  | "http_error"
  | "network_error"
  | "timeout"
  | "aborted"
  | "unsupported";

export interface EndpointCheckResult {
  readonly reachable: boolean;
  readonly statusCode: number | null;
  readonly checkedAt: number;
  readonly durationMs: number;
  readonly error: string | null;
  readonly reason: EndpointCheckReason;
  readonly aborted: boolean;
  readonly timedOut: boolean;
}

export interface NetworkStatusOptions {
  /**
   * Default endpoint check options used when `check()` is called without
   * arguments, or when `pollInterval` is explicitly set.
   * No network requests are made automatically unless `pollInterval` is set.
   */
  endpoint?: EndpointCheckOptions;
  /**
   * Optional periodic check interval in milliseconds.
   * Disabled by default. Requires `endpoint.url` to run.
   */
  pollInterval?: number;
}

export interface NetworkStatusController {
  /**
   * Returns the current immutable state snapshot.
   */
  getState(): NetworkState;
  /**
   * Subscribes to state changes. Returns an unsubscribe function.
   */
  subscribe(listener: NetworkListener): () => void;
  /**
   * Runs an endpoint reachability check against a caller-provided URL.
   * Updates status to `"checking"`, then `"reachable"` or `"unreachable"`.
   */
  check(options?: EndpointCheckOptions): Promise<EndpointCheckResult>;
  /**
   * Removes event listeners, aborts in-flight checks, clears polling timers,
   * and clears subscribers. Idempotent.
   */
  destroy(): void;
}
