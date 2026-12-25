import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import {
  createNetworkStatus,
  UNKNOWN_NETWORK_STATE,
} from "../core/create-network-status.js";
import type {
  EndpointCheckOptions,
  EndpointCheckResult,
  NetworkState,
  NetworkStatusController,
  NetworkStatusOptions,
} from "../core/types.js";

export type UseNetworkStatusOptions = NetworkStatusOptions;

export interface UseNetworkStatusResult extends NetworkState {
  check: (options?: EndpointCheckOptions) => Promise<EndpointCheckResult>;
}

interface InternalStore {
  getSnapshot: () => NetworkState;
  getServerSnapshot: () => NetworkState;
  subscribe: (onStoreChange: () => void) => () => void;
  setController: (controller: NetworkStatusController | null) => void;
  getController: () => NetworkStatusController | null;
}

function createInternalStore(): InternalStore {
  let controller: NetworkStatusController | null = null;
  let unsubscribeController: (() => void) | null = null;
  const listeners = new Set<() => void>();

  const notify = () => {
    for (const listener of Array.from(listeners)) {
      listener();
    }
  };

  return {
    getSnapshot: () =>
      controller ? controller.getState() : UNKNOWN_NETWORK_STATE,
    getServerSnapshot: () => UNKNOWN_NETWORK_STATE,
    subscribe: (onStoreChange) => {
      listeners.add(onStoreChange);
      return () => {
        listeners.delete(onStoreChange);
      };
    },
    setController: (nextController) => {
      if (unsubscribeController) {
        unsubscribeController();
        unsubscribeController = null;
      }
      controller = nextController;
      if (controller) {
        unsubscribeController = controller.subscribe(notify);
      }
      notify();
    },
    getController: () => controller,
  };
}

/**
 * SSR- and hydration-safe React hook for tracking browser connectivity hints
 * and optionally checking a caller-provided service endpoint.
 *
 * Initial server render and initial client hydration both use
 * `UNKNOWN_NETWORK_STATE`, then sync to the live browser state after mount via
 * `useSyncExternalStore`.
 */
export function useNetworkStatus(
  options?: UseNetworkStatusOptions
): UseNetworkStatusResult {
  const optionsRef = useRef<UseNetworkStatusOptions | undefined>(options);
  optionsRef.current = options;

  const storeRef = useRef<InternalStore | null>(null);
  if (storeRef.current === null) {
    storeRef.current = createInternalStore();
  }
  const store = storeRef.current;

  const state = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot
  );

  useEffect(() => {
    const controller = createNetworkStatus();
    store.setController(controller);

    return () => {
      controller.destroy();
      store.setController(null);
    };
  }, [store]);

  const pollInterval = options?.pollInterval;
  const endpointUrl = options?.endpoint?.url;

  useEffect(() => {
    if (
      typeof pollInterval !== "number" ||
      pollInterval <= 0 ||
      !Number.isFinite(pollInterval) ||
      typeof endpointUrl !== "string" ||
      endpointUrl.trim().length === 0
    ) {
      return;
    }

    const timer = setInterval(() => {
      const controller = store.getController();
      const defaultEndpoint = optionsRef.current?.endpoint;
      if (controller && defaultEndpoint?.url) {
        void controller.check(defaultEndpoint).catch(() => {});
      }
    }, pollInterval);

    return () => {
      clearInterval(timer);
    };
  }, [pollInterval, endpointUrl, store]);

  const check = useCallback(
    async (
      checkOptions?: EndpointCheckOptions
    ): Promise<EndpointCheckResult> => {
      const defaultEndpoint = optionsRef.current?.endpoint;
      const merged: EndpointCheckOptions | undefined = defaultEndpoint
        ? checkOptions
          ? {
              ...defaultEndpoint,
              ...checkOptions,
              headers: checkOptions.headers ?? defaultEndpoint.headers,
            }
          : defaultEndpoint
        : checkOptions;

      if (
        !merged ||
        typeof merged.url !== "string" ||
        merged.url.trim().length === 0
      ) {
        throw new TypeError("check() requires a non-empty url option.");
      }

      const controller = store.getController();
      if (!controller) {
        const now = Date.now();
        return Object.freeze({
          reachable: false,
          statusCode: null,
          checkedAt: now,
          durationMs: 0,
          error: "Network status hook is not mounted",
          reason: "aborted",
          aborted: true,
          timedOut: false,
        });
      }

      return controller.check(merged);
    },
    [store]
  );

  return {
    online: state.online,
    status: state.status,
    supported: state.supported,
    lastCheckedAt: state.lastCheckedAt,
    lastError: state.lastError,
    statusCode: state.statusCode,
    check,
  };
}
