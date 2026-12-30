# Run: ws 8.23.4, bowser 2.15.1, tar-fs 2.1.6 and 3.1.5

- **Date:** 2026-12-30
- **Branch:** `chore/bump-ws-bowser-tar-fs`. No spec: a dependency update (`direct`).
- **Agent and model:** Claude Code, Claude Opus 5.6 (weekly security routine; the owner asked for this pull request).

## What was done

1. Snyk lists high advisories for `ws`, `bowser` and `tar-fs` that `yarn npm audit` does not report.
2. `yarn up -R ws bowser tar-fs --mode=update-lockfile`: `ws` 8.23.0 → 8.23.4, `bowser` 2.14.1 → 2.15.1, `tar-fs`
   2.1.5 → 2.1.6 and 3.1.4 → 3.1.5. No manifest or `resolutions` change; the 5-day `npmMinimalAgeGate` was not bypassed.

## Validation

- `node scripts/guard.mjs`: no blocking findings.
- The new versions installed on their own (Node.js 25): `ws` echoes a compressed message, both `tar-fs` lines pack and
  extract a folder, `bowser` parses a user agent.
- `yarn verify` was not run locally; CI runs it on the pull request.
