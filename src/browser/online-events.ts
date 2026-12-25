/**
 * Checks whether the current runtime exposes `window`, `navigator`, and a
 * boolean `navigator.onLine` property.
 */
export function isBrowserOnlineSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    typeof navigator.onLine === "boolean"
  );
}

/**
 * Safely reads the browser's `navigator.onLine` connectivity hint.
 * Returns `null` when unavailable (for example, during SSR).
 */
export function readBrowserOnline(): boolean | null {
  if (!isBrowserOnlineSupported()) {
    return null;
  }

  return navigator.onLine;
}

/**
 * Subscribes to `window` `online` and `offline` events.
 * Returns a cleanup function that removes the listeners.
 * Safe to call in non-browser environments (returns a no-op cleanup).
 */
export function subscribeToOnlineEvents(
  onChange: (online: boolean) => void
): () => void {
  if (
    typeof window === "undefined" ||
    typeof window.addEventListener !== "function" ||
    typeof window.removeEventListener !== "function"
  ) {
    return () => {};
  }

  const handleOnline = () => onChange(true);
  const handleOffline = () => onChange(false);

  window.addEventListener("online", handleOnline);
  window.addEventListener("offline", handleOffline);

  let unsubscribed = false;

  return () => {
    if (unsubscribed) {
      return;
    }
    unsubscribed = true;
    window.removeEventListener("online", handleOnline);
    window.removeEventListener("offline", handleOffline);
  };
}
