# Run: #1348 — bump runtime dependencies flagged by Snyk

- **Trigger:** cezar `vereino-issue` run (om-auto-fix-issue 1348), owner approval recorded on the issue ("Tak, załóż z cezar", 2026-12-08); no new package.
- **Issue / branch:** #1348 / `chore/issue-1348-bump-runtime-deps-snyk`.

## Steps

1. Duplicate guard: no other queued or running run for 1348. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. Checked the GitHub advisories of `undici`, `domutils` and `vite` for the patched versions:
   - `undici`: 14 advisories of 2026-12-04, patched in 8.14.1 and 7.30.4. The 7.x line (`@ai-sdk/provider-utils`, `@newrelic/security-agent`, 7.30.1) is affected too, so it is pinned as well (the issue allowed it "if a fix there needs it").
   - `domutils`: fixes in 4.1.0; 4.1.2 adds the `dom-serializer` 3.2.0 security fixes.
   - `vite`: the critical RCE (`__vite-browser-external`) is fixed in 8.3.7; 8.4.2 (published 2026-12-08 08:02Z) only adds features and dependency bumps.
3. Root `resolutions`: `undici@npm:^7.19.0|^7.29.0` → 7.30.4, `undici@npm:^8.4.1|^8.11.2|^8.12.2` → 8.14.1, `domutils@npm:^4.0.2` → 4.1.2, `sanitize-html@npm:2.18.1` (the exact pin of `@open-mercato/core` and `/shared`) → 2.18.2. Direct: `sanitize-html` ^2.18.2, `react-email` ^6.11.8 (`packages/app`), `vite` 8.4.1 (`packages/ui`).
4. `yarn install` refused the 2026-12-04 versions (5-day `npmMinimalAgeGate`); `yarn install --no-time-gate` is not an option of `install`. Resolved once with `YARN_NPM_MINIMAL_AGE_GATE=0 yarn install`, listed every new lock resolution with its publish date, removed the `react-email` entry (6.11.19, 4 days old, no advisory need) and reinstalled with the gate on → 6.11.18.
5. Smoke checks, `yarn npm audit`, `yarn verify`, integration tests (below).
6. Lesson `security-patch-inside-yarn-age-gate`.

## Decisions

- `vite` 8.4.1 instead of the issue's 8.4.2: it carries the RCE fix and is outside the age gate; 8.4.2 was hours old and fixes no advisory. Renovate will bring 8.4.2 once it is out of the window.
- `react-email` 6.11.18 (≥ the issue's 6.11.8), the newest release outside the gate.
- Descriptor-keyed resolutions (`undici@npm:^8.4.1`) instead of a bare `undici` key, so the 7.x and 8.x lines each stay on their own major.
- The `.yarnrc.yml` comment still points at `--no-time-gate` for urgent patches; an edit of `.yarnrc.yml` was refused to this run (protected configuration), so the correct command lives in the lesson.

## Commands and results

- Lockfile: `undici` 7.30.4 and 8.14.1 only; `domutils` 3.2.2 (`htmlparser2` 8 under other parents, not flagged) and 4.1.2; `dom-serializer` 3.2.0; `sanitize-html` 2.18.2 only; `vite` 8.4.1; `react-email` 6.11.18.
- `yarn npm audit --all --recursive --severity high`: 21 findings, all `tar` 7.5.24 via `node-gyp` 13.1.0 (out of scope).
- Smoke (`packages/app`, node ESM): `safeOutboundFetch('https://example.com/')` → 200 through the pinned undici `Agent`; `http://127.0.0.1:1/` → `UnsafeOutboundUrlError`; `https://expired.badssl.com/` → `CERT_HAS_EXPIRED`; `sanitizeHtml` strips `onclick`, `<script>`, `javascript:`; 20 000 nested `<div>` sanitised in 48 ms.
- `yarn verify`: `all 27 step(s) passed` (exit 0).
- `yarn test:integration:vereino --filter TEST-037` (club page blocks): `2 passed (2.1m)`; `--filter TEST-M06` (announcements): `1 passed (1.6m)`.
- `yarn guard`: 9 blocking findings, all expected for this issue: 7 new `resolutions` keys (the fix the issue asks for) and 2 new lock packages, both optional platform binaries of `vite` 8.4.1 / `rolldown` 1.3.4 (`@rolldown/binding-wasm32-wasi`, `napi-windows-process-start-time`, Windows-only, by Vite maintainer sapphi-red). Stopped for the owner's `guard-approved` per SDLC.md.

## Open problems / next steps

- A Snyk re-test would still list build/test tooling only: `tar` (node-gyp), `tar-fs` (testcontainers), `diff` (uvu), `uri-js` (ajv 6), `open` (Storybook).
