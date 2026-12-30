# Run: patched BusyBox, no npm in the runtime images, no X-Powered-By

- **Date:** 2026-12-30
- **Branch:** `chore/harden-runtime-images`. No spec: container and header hardening from the triage of the first weekly
  scan (`direct`, approved by the owner).
- **Agent and model:** Claude Code, Claude Opus 5.6 (weekly security routine).

## What was done

1. `Dockerfile` (runner stage) and `docker/backup/Dockerfile`: `apk upgrade` of `busybox`, `busybox-binsh` and
   `ssl_client` (1.38.0-r9 → r13), because the pinned digest is still the newest `node:24-alpine`; npm and npx removed,
   since both images start only Yarn or Node.
2. `poweredByHeader: false` in `packages/app/next.config.ts`, asserted in ENG-TEST-11.
3. `CONTRIBUTING.md` (scaffold differences) and `docs/ops/security-scans.md` updated.

## Validation

See the pull request. `yarn verify` and `scripts/image-smoke.sh` were not run locally; CI runs them.
