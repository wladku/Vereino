# Run: node-gyp 13.2.0 with tar 8

- **Date:** 2026-12-30
- **Branch:** `chore/bump-node-gyp-tar`. No spec: a dependency update (`direct`).
- **Agent and model:** Claude Code, Claude Opus 5.6 (weekly security routine).

## What was done

1. `node-gyp` 13.2.0 (2026-12-09) depends on `tar` `^8.0.2`, which the triage on #1041 and #1062 was waiting for.
2. `yarn up -R node-gyp tar --mode=update-lockfile`: `node-gyp` 13.1.0 → 13.2.0, `tar` 7.5.24 → 8.2.1. No manifest or
   `resolutions` change; the 5-day `npmMinimalAgeGate` was not bypassed.
3. Removed the `tar` row from the accepted advisories in `CONTRIBUTING.md`: its exit condition is met.

## Validation

- `yarn npm audit --all --recursive`: one `tar` entry is left (GHSA-h4px-73qx-fmc4, low); every high and moderate one is gone.
- `node-gyp` 13.2.0 with `tar` 8.2.1, installed on its own: `node-gyp install 24.0.0` downloads and extracts the Node.js
  headers.
- `node scripts/guard.mjs`: no blocking findings.
- `yarn verify` was not run locally; CI runs it on the pull request.
