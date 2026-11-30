# Run: issue #970 — memory and time caps for test runs

- **Trigger**: cezar `vereino-issue` run `413c18f5-01a8-4be1-9031-4ed2b5165a00` on issue #970 (owner-filed, label `cezar`), skill `om-auto-fix-issue`.
- **Branch**: `fix/issue-970-test-runs-no-memory-time-cap`. No spec (the issue says none is needed: bug fix in tooling).

## Goal

A leaking or never-ending test fails within minutes with a readable message instead of running for hours; normal runs stay green and no faster CI gets slower.

## Measurements (inputs for the caps)

- Last green CI gate (run 46395004769, 2026-11-30): lint 173 s, build 128 s, typecheck 65 s, test 37 s, test:scripts 9 s; every other step under 25 s.
- Playwright shards in the same run: 24.7 min, 32.7 min, 39.8 min (shards 6, 1, 4).
- Local peak RSS of the unit suites (`/usr/bin/time`): core 340 MB, db 221 MB, ui 509 MB, app jest 416 MB, test:scripts 252 MB.

## Steps and decisions

1. Duplicate guard: no other queued/running run for #970. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. `scripts/verify.mjs`: every step runs under a wall-clock limit, default 10 min (about 3.5x the longest CI step, lint; 2x would be under 6 min and turn a slow but healthy lint on a contributor laptop into a failure), override `VERIFY_STEP_TIMEOUT_MINUTES` (0 = off). On the limit the step's whole process tree is killed (POSIX process group / Windows `taskkill /T`), exit code 124, the summary shows `TIME` and the final line names the step and the limit. `spawnSync`'s `timeout` was rejected: it kills `yarn` only and orphans the test processes (lesson `step-timeout-kills-the-process-group`). The step now runs async; Ctrl+C/SIGTERM is forwarded to the group.
3. Heap cap: `NODE_OPTIONS="${NODE_OPTIONS:-} --max-old-space-size=4096"` prefixed to the `test` scripts of app (jest), core, db, ui and to app `test:scripts`. The yarn shell runs the prefix on every OS (no `cross-env`); jest workers and `node --test` file processes inherit it. 4 GiB is 8x the largest measured peak and half the server's 8 GiB per-process watchdog.
4. `node --test` suites also get `--test-timeout=60000` (per test; jest already has `testTimeout: 30000`). A synchronous endless loop is not stopped by either; the verify step limit covers it.
5. Playwright: `globalTimeout` 50 min (longest shard 39.8 min; stays below the 60 min server watchdog, CI shards stop at their 45 min job timeout first). Override `PW_GLOBAL_TIMEOUT_MINUTES` (0 = off) for an unsharded full-suite run, which takes hours.
6. AGENTS.md Validation: one sentence with all limits and the watchdog as last resort.

## Proofs (throw-away tests, not committed)

- Leaking `node --test` file in core: `FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory`, `fail 1`, 2 s, peak RSS 4.25 GB.
- Leaking jest test in app via `yarn test`: `Jest worker ran out of memory and crashed`, `Test Suites: 1 failed, 200 passed`, exit 1 after 8 s.
- Endless synchronous test in test:scripts with `VERIFY_STEP_TIMEOUT_MINUTES=0.5 node scripts/verify.mjs --from test:scripts`: exit 124 after 30 s, `[verify] failed at test:scripts (exceeded the step limit of 0.5 min); fix it and resume with: yarn verify --from test:scripts`, no test process left (`ps -ef`).
- SIGINT to verify during the same hanging step: exit 1, `FAIL test:scripts`, no process left.

## Files changed

`scripts/verify.mjs`, `packages/app/scripts/__tests__/verify.test.mjs`, `packages/{app,core,db,ui}/package.json`, `packages/app/.ai/qa/tests/playwright.config.ts`, `AGENTS.md`, `.ai/lessons/step-timeout-kills-the-process-group.md`, this log.

## Gate

See the PR body for the `yarn verify` and `yarn guard` results.

## Open problems / next steps

- `--max-old-space-size` caps the V8 heap only; a leak of Buffers/ArrayBuffers (external memory) still grows until the step limit or the server watchdog.
