// @vitest-environment node
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  createNetworkStatus,
  isBrowserOnlineSupported,
  readBrowserOnline,
  UNKNOWN_NETWORK_STATE,
} from "../src/index.js";
import { useNetworkStatus } from "../src/react/use-network-status.js";

describe("SSR / Node environment safety", () => {
  it("runs without window or navigator globals", () => {
    expect(typeof window).toBe("undefined");
    expect(isBrowserOnlineSupported()).toBe(false);
    expect(readBrowserOnline()).toBeNull();
  });

  it("returns unknown immutable state from createNetworkStatus()", () => {
    const monitor = createNetworkStatus();

    expect(monitor.getState()).toEqual(UNKNOWN_NETWORK_STATE);
    expect(monitor.getState()).toEqual({
      online: null,
      status: "unknown",
      supported: false,
      lastCheckedAt: null,
      lastError: null,
      statusCode: null,
    });

    const unsubscribe = monitor.subscribe(() => {});
    expect(() => unsubscribe()).not.toThrow();
    expect(() => monitor.destroy()).not.toThrow();
    expect(() => monitor.destroy()).not.toThrow();
  });

  it("renders useNetworkStatus safely via renderToString", () => {
    function StatusView() {
      const state = useNetworkStatus();
      return createElement(
        "span",
        null,
        `${String(state.online)}:${state.status}:${String(state.supported)}`
      );
    }

    const html = renderToString(createElement(StatusView));
    expect(html).toBe("<span>null:unknown:false</span>");
  });
});
