import { StrictMode, act } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  useNetworkStatus,
  type UseNetworkStatusOptions,
  type UseNetworkStatusResult,
} from "../src/react/use-network-status.js";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function setNavigatorOnLine(value: boolean): void {
  Object.defineProperty(window.navigator, "onLine", {
    configurable: true,
    get: () => value,
  });
}

describe("useNetworkStatus", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    setNavigatorOnLine(true);
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
    setNavigatorOnLine(true);
  });

  it("renders hydration-safe unknown state on server and syncs on hydrateRoot without warnings", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    function StatusBadge() {
      const state = useNetworkStatus();
      return (
        <span data-status={state.status} data-online={String(state.online)}>
          {`${state.status}:${String(state.online)}:${String(state.supported)}`}
        </span>
      );
    }

    const ssrHtml = renderToString(<StatusBadge />);
    expect(ssrHtml).toContain("unknown:null:false");

    container.innerHTML = ssrHtml;
    let root!: ReturnType<typeof hydrateRoot>;

    act(() => {
      root = hydrateRoot(container, <StatusBadge />);
    });

    expect(errorSpy).not.toHaveBeenCalled();
    expect(container.textContent).toBe("online:true:true");

    act(() => {
      root.unmount();
    });
  });

  it("tracks browser online/offline events and cleans up on unmount", () => {
    const removeSpy = vi.spyOn(window, "removeEventListener");
    let latest!: UseNetworkStatusResult;

    function StatusReader() {
      latest = useNetworkStatus();
      return <div>{latest.status}</div>;
    }

    const root = createRoot(container);
    act(() => {
      root.render(<StatusReader />);
    });

    expect(latest.online).toBe(true);
    expect(latest.status).toBe("online");
    expect(latest.supported).toBe(true);

    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(latest.online).toBe(false);
    expect(latest.status).toBe("offline");

    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    expect(latest.online).toBe(true);
    expect(latest.status).toBe("online");

    act(() => {
      root.unmount();
    });

    expect(removeSpy).toHaveBeenCalledWith("online", expect.any(Function));
    expect(removeSpy).toHaveBeenCalledWith("offline", expect.any(Function));
  });

  it("supports endpoint reachability checks via returned check()", async () => {
    let latest!: UseNetworkStatusResult;
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 200 }));

    function Checker() {
      latest = useNetworkStatus();
      return <div>{latest.status}</div>;
    }

    const root = createRoot(container);
    act(() => {
      root.render(<Checker />);
    });

    await act(async () => {
      const result = await latest.check({
        url: "https://api.example.com/health",
        fetch: fetchMock,
      });
      expect(result.reachable).toBe(true);
    });

    expect(latest.status).toBe("reachable");
    expect(latest.statusCode).toBe(200);
    expect(latest.lastCheckedAt).not.toBeNull();
    expect(latest.lastError).toBeNull();

    act(() => {
      root.unmount();
    });
  });

  it("clears polling timer on unmount", async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 204 }));

    const options: UseNetworkStatusOptions = {
      endpoint: { url: "https://api.example.com/health", fetch: fetchMock },
      pollInterval: 1000,
    };

    function Poller() {
      const state = useNetworkStatus(options);
      return <div>{state.status}</div>;
    }

    const root = createRoot(container);
    act(() => {
      root.render(<Poller />);
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2500);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    act(() => {
      root.unmount();
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("maintains snapshot referential stability without infinite re-render warnings", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    let renderCount = 0;
    let latest!: UseNetworkStatusResult;

    function StableConsumer() {
      renderCount += 1;
      latest = useNetworkStatus();
      return <div>{latest.status}</div>;
    }

    const root = createRoot(container);
    act(() => {
      root.render(<StableConsumer />);
    });

    const rendersAfterMount = renderCount;
    expect(rendersAfterMount).toBeLessThanOrEqual(4);
    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();

    // Unrelated re-render should not loop or warn
    act(() => {
      root.render(<StableConsumer />);
    });
    expect(renderCount - rendersAfterMount).toBeLessThanOrEqual(2);
    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();

    act(() => {
      root.unmount();
    });
  });

  it("works cleanly under React StrictMode double-mount and unmount", async () => {
    vi.useFakeTimers();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 200 }));
    let latest!: UseNetworkStatusResult;

    const options: UseNetworkStatusOptions = {
      endpoint: { url: "https://api.example.com/health", fetch: fetchMock },
      pollInterval: 1000,
    };

    function StrictConsumer() {
      latest = useNetworkStatus(options);
      return <div>{latest.status}</div>;
    }

    const root = createRoot(container);
    act(() => {
      root.render(
        <StrictMode>
          <StrictConsumer />
        </StrictMode>
      );
    });

    expect(errorSpy).not.toHaveBeenCalled();
    expect(latest.online).toBe(true);
    expect(latest.status).toBe("online");

    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(latest.online).toBe(false);
    expect(latest.status).toBe("offline");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1100);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(latest.status).toBe("reachable");

    act(() => {
      root.unmount();
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(errorSpy).not.toHaveBeenCalled();
  });
});
