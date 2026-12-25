# Changelog

All notable changes to `netbeacon` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0-beta.0] - 2026-12-25

### Added

- Framework-independent core via `netbeacon`:
  - `createNetworkStatus(options?)` controller with `getState()`, `subscribe()`, `check()`, and idempotent `destroy()`.
  - `checkEndpoint(options)` standalone helper with configurable `timeout`, `method`, `headers`, `signal`, `validateStatus`, and `fetch`.
  - Safe browser helpers: `isBrowserOnlineSupported()`, `readBrowserOnline()`, `subscribeToOnlineEvents()`.
  - `UNKNOWN_NETWORK_STATE` constant and full TypeScript types.
- Optional SSR- and hydration-safe React hook via `netbeacon/react`:
  - `useNetworkStatus(options?)` powered by `useSyncExternalStore`.
- Opt-in periodic polling via `pollInterval` (disabled by default; zero automatic network calls).
- Dual ESM + CJS build with generated `.d.ts` / `.d.cts` type declarations via `tsup`.
- Vitest test suite covering core behavior, endpoint checks, SSR safety, and React hydration/lifecycle.
- Unscoped package publishing configuration as `netbeacon` for `isuh & co`.
