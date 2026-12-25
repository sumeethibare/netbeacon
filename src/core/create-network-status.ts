import { checkEndpoint } from "../browser/endpoint-check.js";
import {
  isBrowserOnlineSupported,
  readBrowserOnline,
  subscribeToOnlineEvents,
} from "../browser/online-events.js";
import type {
  EndpointCheckOptions,
  EndpointCheckResult,
  NetworkListener,
  NetworkState,
  NetworkStatusController,
  NetworkStatusOptions,
} from "./types.js";

/**
 * Immutable fallback state used when browser connectivity APIs are unavailable
 * (for example, during server-side rendering).
 */
export const UNKNOWN_NETWORK_STATE: NetworkState = Object.freeze({
  online: null,
  status: "unknown",
  supported: false,
  lastCheckedAt: null,
  lastError: null,
  statusCode: null,
});

function getInitialNetworkState(): NetworkState {
  if (!isBrowserOnlineSupported()) {
    return UNKNOWN_NETWORK_STATE;
  }

  const online = readBrowserOnline();
  if (online === null) {
    return UNKNOWN_NETWORK_STATE;
  }

  return Object.freeze({
    online,
    status: online ? "online" : "offline",
    supported: true,
    lastCheckedAt: null,
    lastError: null,
    statusCode: null,
  });
}

function areStatesEqual(a: NetworkState, b: NetworkState): boolean {
  return (
    a.online === b.online &&
    a.status === b.status &&
    a.supported === b.supported &&
    a.lastCheckedAt === b.lastCheckedAt &&
    a.lastError === b.lastError &&
    a.statusCode === b.statusCode
  );
}

function getConnectivityStatus(online: boolean | null): NetworkState["status"] {
  if (online === true) return "online";
  if (online === false) return "offline";
  return "unknown";
}

function mergeEndpointOptions(
  defaults: EndpointCheckOptions | undefined,
  overrides: EndpointCheckOptions | undefined
): EndpointCheckOptions | undefined {
  if (!defaults) return overrides;
  if (!overrides) return defaults;
  return {
    ...defaults,
    ...overrides,
    headers: overrides.headers ?? defaults.headers,
  };
}

/**
 * Creates a framework-independent network status monitor.
 *
 * Reads `navigator.onLine` safely (falling back to `status: "unknown"` during
 * SSR), listens to browser `online`/`offline` events, and optionally checks
 * caller-provided endpoint URLs on demand or on an explicit `pollInterval`.
 */
export function createNetworkStatus(
  options?: NetworkStatusOptions
): NetworkStatusController {
  let state: NetworkState = getInitialNetworkState();
  let destroyed = false;
  let activeCheckId = 0;
  let pollTimer: ReturnType<typeof setInterval> | null = null;

  const listeners = new Set<NetworkListener>();
  const activeControllers = new Set<AbortController>();

  const setState = (patch: Partial<NetworkState>): void => {
    if (destroyed) return;
    const nextState: NetworkState = Object.freeze({
      ...state,
      ...patch,
    });
    if (areStatesEqual(state, nextState)) {
      return;
    }
    state = nextState;
    for (const listener of Array.from(listeners)) {
      try {
        listener(state);
      } catch (err) {
        if (
          typeof console !== "undefined" &&
          typeof console.error === "function"
        ) {
          console.error("[network-status] Error in subscriber listener:", err);
        }
      }
    }
  };

  const unsubscribeEvents = subscribeToOnlineEvents((online) => {
    if (destroyed) return;
    if (online !== state.online) {
      activeCheckId++;
    }
    setState({
      online,
      status: online ? "online" : "offline",
      supported: true,
    });
  });

  const getState = (): NetworkState => state;

  const subscribe = (listener: NetworkListener): (() => void) => {
    if (destroyed) {
      return () => {};
    }
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  const check = async (
    checkOptions?: EndpointCheckOptions
  ): Promise<EndpointCheckResult> => {
    const merged = mergeEndpointOptions(options?.endpoint, checkOptions);

    if (
      !merged ||
      typeof merged.url !== "string" ||
      merged.url.trim().length === 0
    ) {
      throw new TypeError("check() requires a non-empty url option.");
    }

    if (destroyed) {
      const now = Date.now();
      return Object.freeze({
        reachable: false,
        statusCode: null,
        checkedAt: now,
        durationMs: 0,
        error: "Network status controller has been destroyed",
        reason: "aborted",
        aborted: true,
        timedOut: false,
      });
    }

    const externalSignal = merged.signal;
    if (externalSignal?.aborted) {
      const now = Date.now();
      return Object.freeze({
        reachable: false,
        statusCode: null,
        checkedAt: now,
        durationMs: 0,
        error: "Request aborted",
        reason: "aborted",
        aborted: true,
        timedOut: false,
      });
    }

    const controller = new AbortController();
    const checkId = ++activeCheckId;

    const handleExternalAbort = () => {
      controller.abort(externalSignal?.reason);
    };

    try {
      if (externalSignal) {
        externalSignal.addEventListener("abort", handleExternalAbort, {
          once: true,
        });
      }

      activeControllers.add(controller);
      setState({ status: "checking" });

      const result = await checkEndpoint({
        ...merged,
        signal: controller.signal,
      });

      if (destroyed) {
        if (result.aborted) {
          return result;
        }
        return Object.freeze({
          ...result,
          reachable: false,
          error: "Network status controller has been destroyed",
          reason: "aborted",
          aborted: true,
          timedOut: false,
        });
      }

      if (checkId !== activeCheckId) {
        return result;
      }

      if (result.aborted) {
        if (state.status === "checking") {
          setState({ status: getConnectivityStatus(state.online) });
        }
        return result;
      }

      setState({
        status: result.reachable ? "reachable" : "unreachable",
        lastCheckedAt: result.checkedAt,
        lastError: result.error,
        statusCode: result.statusCode,
      });

      return result;
    } catch (err) {
      if (!destroyed && checkId === activeCheckId && state.status === "checking") {
        setState({ status: getConnectivityStatus(state.online) });
      }
      throw err;
    } finally {
      activeControllers.delete(controller);
      if (externalSignal) {
        externalSignal.removeEventListener("abort", handleExternalAbort);
      }
    }
  };

  const pollInterval = options?.pollInterval;
  if (
    typeof pollInterval === "number" &&
    pollInterval > 0 &&
    Number.isFinite(pollInterval) &&
    typeof options?.endpoint?.url === "string" &&
    options.endpoint.url.trim().length > 0
  ) {
    pollTimer = setInterval(() => {
      if (!destroyed) {
        void check().catch(() => {});
      }
    }, pollInterval);
  }

  const destroy = (): void => {
    if (destroyed) {
      return;
    }
    destroyed = true;

    if (pollTimer !== null) {
      clearInterval(pollTimer);
      pollTimer = null;
    }

    unsubscribeEvents();

    for (const controller of Array.from(activeControllers)) {
      controller.abort();
    }
    activeControllers.clear();

    listeners.clear();
  };

  return {
    getState,
    subscribe,
    check,
    destroy,
  };
}
