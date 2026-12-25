# Release Checklist — `netbeacon`

Repository: [`sumeethibare/network-status`](https://github.com/sumeethibare/network-status)  
Maintainer brand: **isuh & co** (*Small packages. Useful solutions.*)

> **Important:** Unscoped `network-status` is already taken on npm (checked 2026-12-25: `latest=1.0.2`). This package publishes as the unscoped **`netbeacon`** package.

---

## 1. One-Time Setup & Package Name Verification (Before First Publish)

- [ ] Confirm you are logged into the intended npm account and that **`netbeacon`** is available (or already owned by you) on npm.
  - Check login: `npm whoami`
  - Check package availability: `npm view netbeacon`
- [ ] Enable **2FA** on your npm account (`auth-and-writes` recommended).
- [ ] Confirm the GitHub repository exists at `https://github.com/sumeethibare/network-status` and matches `package.json` `repository`, `homepage`, and `bugs` URLs.
- [ ] Verify branch protection / required CI check (`check` matrix on Node.js `22`, `24`, `26`).

---

## 2. Pre-Release Checks

- [ ] Working tree is clean on `main` and up to date with `origin/main`.
- [ ] `CHANGELOG.md` is updated with release notes and date.
- [ ] `README.md` matches the public API and all examples use `netbeacon` / `netbeacon/react`.
- [ ] Run full local verification:
  ```bash
  npm ci
  npm run typecheck
  npm run build
  npm test
  npm pack --dry-run
  ```
- [ ] Inspect `npm pack --dry-run` output:
  - Tarball name matches the version (e.g. `netbeacon-0.1.0-beta.0.tgz` or `netbeacon-0.1.0.tgz`).
  - Contains **only** `dist/`, `README.md`, `LICENSE`, and `package.json`.
  - No `src/`, `tests/`, `.github/`, or stray config files are included.

---

## 3. Beta Release Procedure (`0.1.0-beta.0`)

Publish a beta prerelease first to validate packaging, exports, types, and registry metadata:

1. Bump version to beta (creates a commit and git tag):
   ```bash
   npm version 0.1.0-beta.0
   ```
2. Verify package tarball:
   ```bash
   npm pack --dry-run
   ```
3. Publish under the `beta` dist-tag:
   ```bash
   npm publish --tag beta
   ```
   *(Note: `prepublishOnly` automatically runs `typecheck`, `build`, and `test`.)*
4. Push commit and tag to GitHub:
   ```bash
   git push origin main --follow-tags
   ```
5. Smoke-test installation in a scratch directory:
   ```bash
   npm install netbeacon@beta
   ```
   Verify both ESM/CJS imports (`netbeacon`, `netbeacon/react`) and TypeScript types resolve cleanly.

---

## 4. Stable Release Procedure (`0.1.0` / `X.Y.Z`)

1. Bump version (`patch`, `minor`, `major`, or explicit `0.1.0`):
   ```bash
   npm version 0.1.0
   ```
2. Update `CHANGELOG.md` heading & date if not already finalized.
3. Verify tarball and publish:
   ```bash
   npm pack --dry-run
   npm publish
   ```
4. Push commit and tag:
   ```bash
   git push origin main --follow-tags
   ```
5. Create a GitHub Release at `https://github.com/sumeethibare/network-status/releases/new`:
   - Select tag `v0.1.0` (or `vX.Y.Z`).
   - Use `.github/RELEASE_NOTES_TEMPLATE.md` as the starting body.
   - Mark prerelease checkbox for `-beta.*` / `-rc.*` tags; leave unchecked for stable releases.
   - Publish release.

---

## 5. Post-Release Verification

- [ ] Verify package page renders correctly: https://www.npmjs.com/package/netbeacon
- [ ] Confirm dist-tags look right:
  ```bash
  npm view netbeacon dist-tags
  ```
- [ ] Confirm README shields.io badges render (npm version, CI, license).
- [ ] Test installing `netbeacon@latest` in a clean project (both vanilla TS and React SSR/browser).

---

## 6. Rollback & Deprecation

npm does **not** allow overwriting a published version, and unpublishing is restricted after 72 hours. If a bad release ships:

1. **Preferred — deprecate the broken version and ship a patch fix:**
   ```bash
   npm deprecate netbeacon@0.1.0 "Known issue: <brief reason>. Please upgrade to 0.1.1."
   ```
2. **If `latest` points to a broken version and a previous good version exists:**
   ```bash
   npm dist-tag add netbeacon@<good-version> latest
   ```
3. **Unpublish (emergency only, within 72 hours):**
   ```bash
   npm unpublish netbeacon@<bad-version>
   ```
   *(Only use if absolutely necessary — deprecation + patch release is safer for downstream lockfiles.)*
4. Update the GitHub Release notes to warn users and link to the fixed version or security advisory.
