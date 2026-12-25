# Contributing to netbeacon

Thank you for considering contributing to [`netbeacon`](https://github.com/sumeethibare/network-status), built by **isuh & co**!

## Guiding Principles

1. **Zero runtime dependencies** — keep the core lightweight and dependency-free.
2. **Honest semantics** — never conflate `navigator.onLine` with guaranteed internet or API reachability, and never send requests to hard-coded third-party URLs.
3. **SSR & hydration safety** — avoid accessing browser globals at module import time or during initial React render.
4. **Clean cleanup** — every listener, timer, and `AbortController` must be cleaned up on `destroy()` or unmount.

## Prerequisites

- **Runtime / SSR target:** Node.js `>=18.0.0`
- **Development tooling & CI:** Node.js `22`, `24`, or `26` (required by `tsup@9` and `vitest@5`)
- **npm** (ships with Node.js)

## Development Workflow

```bash
git clone https://github.com/sumeethibare/network-status.git
cd network-status
npm ci
npm run typecheck
npm run build
npm test
```

All three checks (`typecheck`, `build`, and `test`) must pass before opening a pull request. CI runs these checks across Node.js `22`, `24`, and `26`.

## Pull Requests

- Keep changes focused and well-scoped.
- Add or update unit tests in `tests/` for behavioral changes.
- Update `README.md` if public APIs or defaults change.
- Follow the existing TypeScript strict mode settings.
- Use the pull request template checklist when opening your PR on `sumeethibare/network-status`.

## Reporting Bugs & Suggesting Features

- Open a bug report or feature request using the issue templates at [sumeethibare/network-status/issues](https://github.com/sumeethibare/network-status/issues).
- For security issues, please follow [SECURITY.md](./SECURITY.md) instead of opening a public issue.
- All participation is governed by our [Code of Conduct](./CODE_OF_CONDUCT.md).

---

Built by **isuh & co** — *Small packages. Useful solutions.*
