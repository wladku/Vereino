# Run: #1257 — cross-spawn 7.1.0 → 7.1.2 (GHSA-w3gc-668g-rf8f)

- **Trigger:** Cezar run `87195c31` (workflow `vereino-issue`, `om-auto-fix-issue`), queued by the `cezar` label on #1257 (2026-12-06T19:58Z).
- **Issue:** #1257 (Dependabot alert #123, `cross-spawn` command injection on Windows, fixed in 7.1.1). **Branch:** `fix/issue-1257-cross-spawn-advisory`.
- **Date:** 2026-12-06.

## Steps

1. Duplicate guard: only this run for #1257. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. `yarn up -R cross-spawn` refreshed the one lockfile entry `cross-spawn@npm:^7.0.3, ^7.0.5, ^7.0.6` from 7.1.0 to 7.1.2 (published 2026-11-29, past the 5-day `npmMinimalAgeGate`). No `package.json` or `resolutions` change.
3. Checked the acceptance criteria and ran the gate.

## Decisions

- Patch inside the declared ranges, as the issue specifies; 8.x stays out of scope.
- `yarn dev` was not started on purpose against a database: this worktree has no `.env` and the owner's sandboxes are off limits. The dev runner was, however, started by accident (see below), and it spawned the generators and the Next.js runtime through `cross-spawn` 7.1.2 without errors; only the login warm-up failed (HTTP 500, no database on `localhost:5432`).

## Incident

An import of `packages/app/scripts/dev-runtime.mjs` (meant as a module-load check) started the whole dev server on port 3000 and created `packages/app/.env` from `.env.example`. Stopped at once; nothing listened on 5432, so no database was reached; the untracked `.env` was deleted. Recorded as lesson `dev-runtime-script-starts-the-server-on-import`.

## Files changed

- `yarn.lock` (the `cross-spawn` entry: version, resolution, checksum).
- `.ai/lessons/dev-runtime-script-starts-the-server-on-import.md` (new).
- `.ai/runs/2026-12-06-issue-1257-cross-spawn-advisory.md` (this log).

## Commands and results

- `yarn why cross-spawn` → 10 dependents, all `cross-spawn@npm:7.1.2`.
- `yarn npm audit --all --recursive | grep -ic cross-spawn` → `0`.
- `node -e "require('cross-spawn').sync('node',['-v'])"` in `packages/app` → `7.1.2 v24.22.3`.
- `yarn lessons:check` → catalog valid.
- `yarn verify` → `all 26 step(s) passed`.
- No integration test added or changed (lockfile-only change).

## Open problems / next steps

- None. Dependabot alert #123 should close when the PR merges.
