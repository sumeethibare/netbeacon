# netbeacon

[![npm version](https://img.shields.io/npm/v/netbeacon)](https://www.npmjs.com/package/netbeacon)
[![CI](https://github.com/sumeethibare/network-status/actions/workflows/ci.yml/badge.svg)](https://github.com/sumeethibare/network-status/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/sumeethibare/network-status)](./LICENSE)

Know when the browser reports connectivity changes, and optionally verify whether your service is reachable.

> **isuh & co** — *Small packages. Useful solutions.*

- **Zero runtime dependencies**
- **Framework-independent core** (`netbeacon`) + **optional React hook** (`netbeacon/react`)
- **SSR- & hydration-safe** (`useSyncExternalStore` with stable server snapshot)
- **Dual ESM + CJS** with full TypeScript definitions
- **No hard-coded third-party pings** — you choose if and when an endpoint check runs

## 1. Why This Package Exists

> `navigator.onLine` is only a **browser connectivity hint**, **not** proof that the internet or your API is reachable.

- A browser can report `online: true` on a captive portal, corporate proxy, broken DNS, or dead Wi-Fi uplink.
- Conversely, an endpoint check returning `unreachable` means **only that specific endpoint** failed to respond as expected (it could be down, blocked by CORS, timing out, or returning `5xx`). It does **not** prove the entire internet is unavailable.

Most ad-hoc helpers conflate these signals or silently ping third-party URLs. `netbeacon` models browser hints and endpoint reachability explicitly, makes zero network requests unless you ask, and never claims more than it knows.

## 2. Installation

```bash
npm install netbeacon
```

With pnpm or yarn:

```bash
pnpm add netbeacon
yarn add netbeacon
```

React (`>=18.0.0`) is an **optional peer dependency** — only needed if you import `netbeacon/react`.

## 3. Quick Start

### Vanilla JS / TypeScript

```ts
import { createNetworkStatus } from "netbeacon";

const network = createNetworkStatus();

console.log(network.getState());
// {
//   online: true,
//   status: "online",
//   supported: true,
//   lastCheckedAt: null,
//   lastError: null,
//   statusCode: null
// }

const unsubscribe = network.subscribe((state) => {
  console.log("Network state changed:", state);
});

// Optional: verify your own backend endpoint
const result = await network.check({
  url: "https://api.example.com/health",
  timeout: 3000,
});
console.log(result.reachable, result.statusCode, result.reason);

// Clean up listeners, timers, and any in-flight checks
unsubscribe();
network.destroy();
```

### React

```tsx
import { useNetworkStatus } from "netbeacon/react";

export function ConnectionBanner() {
  const { online, status, lastError, statusCode, check } = useNetworkStatus();

  return (
    <div>
      <p>
        Status: {status} (browser hint: {String(online)})
      </p>
      {statusCode !== null && <p>Last HTTP status: {statusCode}</p>}
      {lastError && <p>Last error: {lastError}</p>}
      <button onClick={() => void check({ url: "/api/health" })}>
        Check API reachability
      </button>
    </div>
  );
}
```

## 4. API Reference

### Entry Points

| Entry Point | Exports |
| --- | --- |
| `netbeacon` | `createNetworkStatus`, `checkEndpoint`, `UNKNOWN_NETWORK_STATE`, `DEFAULT_CHECK_METHOD`, `DEFAULT_CHECK_TIMEOUT_MS`, `defaultValidateStatus`, `isBrowserOnlineSupported`, `readBrowserOnline`, `subscribeToOnlineEvents`, and all TypeScript types |
| `netbeacon/react` | `useNetworkStatus`, `UseNetworkStatusOptions`, `UseNetworkStatusResult` |

### `createNetworkStatus(options?)`

Creates a `NetworkStatusController`. Accepts optional `NetworkStatusOptions`:

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `endpoint` | `EndpointCheckOptions` | `undefined` | Default endpoint config used when `check()` is called with no arguments or when `pollInterval` is enabled. |
| `pollInterval` | `number` | `undefined` | Optional periodic check interval in ms. Disabled by default; requires `endpoint.url` to run. |

Controller methods:
- `getState(): NetworkState` — returns the current immutable snapshot.
- `subscribe(listener): () => void` — registers a listener notified on state changes. Supports multiple subscribers.
- `check(options?): Promise<EndpointCheckResult>` — probes a caller-provided URL and updates state (`checking` → `reachable` / `unreachable`). Aborted checks revert `checking` back to the browser connectivity status without marking the endpoint unreachable. Older in-flight checks cannot overwrite newer check results or newer `online`/`offline` transitions.
- `destroy(): void` — removes listeners, aborts in-flight checks, clears polling timers, and removes all subscribers. Idempotent.

### `useNetworkStatus(options?)`

SSR- and hydration-safe React hook returning `{ online, status, supported, lastCheckedAt, lastError, statusCode, check }`. Cleans up listeners, polling intervals, and in-flight checks on unmount.

### `checkEndpoint(options)`

Standalone helper for one-off endpoint probes without creating a controller.

#### `EndpointCheckOptions`

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `url` | `string` | *(required)* | Target URL to check. |
| `timeout` | `number` | `5000` | Positive finite timeout in milliseconds before aborting (throws `RangeError` for `0`, negative, `NaN`, or `Infinity`). |
| `method` | `string` | `"HEAD"` | HTTP method (use `"GET"` if your endpoint does not support `HEAD`). |
| `headers` | `HeadersInit` | `undefined` | Optional HTTP headers. |
| `signal` | `AbortSignal` | `undefined` | Optional external `AbortSignal` to cancel the check. |
| `validateStatus` | `(status: number) => boolean` | `status >= 200 && status < 400` | Determines whether an HTTP status counts as reachable. |
| `fetch` | `typeof fetch` | `globalThis.fetch` | Optional fetch override for testing or custom runtimes. |

#### `EndpointCheckResult`

```ts
interface EndpointCheckResult {
  readonly reachable: boolean;
  readonly statusCode: number | null;
  readonly checkedAt: number;
  readonly durationMs: number;
  readonly error: string | null;
  readonly reason: "ok" | "http_error" | "network_error" | "timeout" | "aborted" | "unsupported";
  readonly aborted: boolean;
  readonly timedOut: boolean;
}
```

### State Model (`NetworkState`)

```ts
type NetworkPhase =
  | "online"
  | "offline"
  | "checking"
  | "reachable"
  | "unreachable"
  | "unknown";

interface NetworkState {
  readonly online: boolean | null;
  readonly status: NetworkPhase;
  readonly supported: boolean;
  readonly lastCheckedAt: number | null;
  readonly lastError: string | null;
  readonly statusCode: number | null;
}
```

| Field | Description |
| --- | --- |
| `online` | Mirrors `navigator.onLine`, or `null` when unavailable (SSR). |
| `status` | Current phase reflecting browser hints and optional endpoint checks. |
| `supported` | `true` when `window`, `navigator`, and boolean `navigator.onLine` exist. |
| `lastCheckedAt` | Unix timestamp (ms) of the last completed endpoint check, or `null`. |
| `lastError` | Error message from the last failed endpoint check, or `null`. |
| `statusCode` | HTTP status code from the last endpoint check response, or `null`. |

## 5. Practical Examples

### Opt-in Periodic Polling

Polling is **disabled by default**. To enable it, pass both `endpoint.url` and a positive `pollInterval`:

```ts
import { createNetworkStatus } from "netbeacon";

const network = createNetworkStatus({
  endpoint: { url: "/api/health", method: "GET" },
  pollInterval: 30_000,
});

// Later, stop polling and remove listeners
network.destroy();
```

### Standalone Check with Custom Status Validation & AbortSignal

```ts
import { checkEndpoint } from "netbeacon";

const controller = new AbortController();

const result = await checkEndpoint({
  url: "https://api.example.com/health",
  method: "GET",
  timeout: 4000,
  signal: controller.signal,
  validateStatus: (status) => status === 200,
});

if (!result.reachable) {
  console.warn(`Check failed (${result.reason}):`, result.error);
}
```

### React Retry Button Using Default Endpoint

```tsx
import { useNetworkStatus } from "netbeacon/react";

export function ApiHealthButton() {
  const { status, lastCheckedAt, check } = useNetworkStatus({
    endpoint: { url: "/api/health", method: "GET", timeout: 3000 },
  });

  return (
    <div>
      <span>API status: {status}</span>
      {lastCheckedAt && (
        <span> (checked {new Date(lastCheckedAt).toLocaleTimeString()})</span>
      )}
      <button onClick={() => void check()} disabled={status === "checking"}>
        {status === "checking" ? "Checking..." : "Recheck"}
      </button>
    </div>
  );
}
```

## 6. Framework Compatibility & SSR

- **Vanilla JS / TypeScript, Vue, Svelte, Angular, Solid, etc.:** import `netbeacon` (zero framework dependencies).
- **React 18+ (Next.js, Remix, React Router, Vite):** import `useNetworkStatus` from `netbeacon/react`.
- **SSR & Hydration Safety:**
  - Importing `netbeacon` or `netbeacon/react` in Node.js never accesses browser globals.
  - `createNetworkStatus()` returns `UNKNOWN_NETWORK_STATE` (`online: null`, `status: "unknown"`, `supported: false`) when `window` or `navigator.onLine` is unavailable.
  - `useNetworkStatus()` uses `useSyncExternalStore` with `UNKNOWN_NETWORK_STATE` as the server snapshot, preventing React hydration mismatches and syncing to the live browser state after mount.
- **Module Formats:** dual ESM + CJS exports with generated `.d.ts` and `.d.cts` type declarations.

## 7. Limitations

- Requires modern browsers providing `navigator.onLine`, `window.addEventListener`, `fetch`, and `AbortController` for full functionality.
- Node.js `>=18.0.0` is supported for runtime/SSR usage; development tooling and CI (`tsup@9`, `vitest@5`) target Node.js `22`, `24`, and `26`.
- Cross-origin health check endpoints must configure appropriate CORS headers.
- Some APIs reject `HEAD` requests with `405 Method Not Allowed`; pass `method: "GET"` in that case.
- A successful check means the specific URL answered with an accepted status code at that instant — not that subsequent requests are guaranteed to succeed.
- A failed check means that specific URL was unreachable or returned a disallowed status — not necessarily that the entire internet is down.

## 8. Contributing

Contributions are welcome!

```bash
git clone https://github.com/sumeethibare/network-status.git
cd network-status
npm ci
npm run typecheck
npm run build
npm test
```

- See [CONTRIBUTING.md](./CONTRIBUTING.md) for contribution guidelines.
- See [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) for community expectations.
- See [SECURITY.md](./SECURITY.md) for vulnerability reporting.
- See [CHANGELOG.md](./CHANGELOG.md) for release history.

## 9. License

Released under the [MIT License](./LICENSE) © 2026 **isuh & co**.

---

Built by isuh & co — Small packages. Useful solutions.
