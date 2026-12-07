# Run: patch websocket-driver 0.8.1 → 0.8.3 (#1214)

- **Trigger:** Cezar run `4e6039e4-4c8f-457a-b20b-16ed19ee4e27`, workflow `vereino-issue`, issue labeled `cezar` (2026-12-06T16:36Z).
- **Issue:** #1214 (filed by the owner from the dependency audit of #1211).
- **Branch:** `fix/issue-1214-patch-websocket-driver`
- **Skill:** `om-auto-fix-issue` with the repo-local override.

## Goal

Refresh the lockfile entry `websocket-driver@npm:>=0.5.1` from 0.8.1 to 0.8.3 inside the declared range, closing GHSA-j7r2-xppq-m353, GHSA-pgmr-8h6h-x8vv and GHSA-mxfr-rg9v-vp3c (Dependabot #121, #125, #126). No `resolutions` override, no new dependency.

## Steps

1. Duplicate guard: no other queued or running run for #1214.
2. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
3. 0.8.3 was published 2026-12-01T19:39:02Z; the 5-day `npmMinimalAgeGate` admits it only from 2026-12-06T19:39Z. The run waited for the gate instead of bypassing it (`--no-time-gate` or a preapproval would weaken the supply-chain guard, an Ask First item).
4. At 19:40Z ran `yarn up -R websocket-driver`: the resolution changed `websocket-driver@npm:0.8.1` → `0.8.3`; `yarn.lock` diff touches only that entry (version, resolution, checksum).
5. Checked: `yarn why`, `yarn npm audit`, `yarn guard`, `yarn verify` (below).
6. Committed, pushed, opened the PR (`Fixes #1214`).

## Decisions

- Wait for the age gate rather than bypass it: the issue itself names the gate time, and the gate is a security control.
- 0.8.2 (already past the gate) was not taken as an intermediate step: it fixes only one of the three advisories.

## Files changed

- `yarn.lock` (the `websocket-driver@npm:>=0.5.1` entry only)
- this run log

## Commands and results

- `yarn why websocket-driver` → `faye-websocket@npm:0.11.4` → `websocket-driver@npm:0.8.3 (via npm:>=0.5.1)` only.
- `yarn npm audit --all --recursive | grep -ci websocket-driver` → `0`.
- `yarn guard` → "No blocking findings."
- `yarn verify` → `[verify] all 26 step(s) passed`.
- Integration tests: none; the change adds or edits no integration test and no code path (a lockfile patch inside the declared range of a transitive dependency of `firebase-admin`).

## Open problems

None.

## Next steps

Merge train picks up the PR; Dependabot alerts #121, #125, #126 close on merge.
