# Run: issue #1868 — integration shards hit the 50-minute cap again

- **Trigger:** cezar `vereino-issue` run (issue labelled `cezar`), skill `om-auto-fix-issue` with the repo-local override.
- **Issue / branch:** #1868 / `fix/issue-1868-integration-shards-time-out`.
- **Goal:** refresh `packages/app/.ai/qa/shard-durations.json` from recent full runs, recheck the planned load per shard
  against the 50 min Playwright cap, and raise the shard count if needed; do not raise the timeout or weaken tests.

## Steps

1. Duplicate guard: no other queued or running run for 1868. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Current table (refreshed on #1856 the day before) planned 35.9 min per shard on ten. So the table was not stale;
   the load sat too close to the cap.
3. Job times of the ten latest green full `main` push runs: shards 1-2 (self-hosted, `CI_SELF_HOSTED_SHARDS=2`) took
   25-42 min per job, shards 3-10 (GitHub-hosted) up to 56 min per job.
4. Downloaded the 80 `playwright-report-shard-*` artifacts of eight green full `main` runs: 50943842063, 50925177546,
   50925166100, 50897752257, 50897740847, 50897716039, 50849407093, 50830746549. For each shard, compared the measured
   test time with the time the current table plans for the same files: ratio 0.75-1.31; GitHub-hosted shards reached
   44-46 min of tests for 35-37 planned.
5. `node packages/app/scripts/vereino-shard-plan.mjs update <the 80 results.json>`, then the `show` plans below.
6. Leave-one-out: for each of the eight runs, planned with the table built from the other seven and measured that
   run's worst shard.
7. Raised `MAX_SHARDS` in `scripts/ci-scope.mjs` from 10 to 12 (the full suite's matrix and the scoped runs' cap) and
   updated its test, the `ci.yml` comments and `docs/ops/ci-runners.md`.
8. Checked the `main` ruleset: it requires `gate`, `integration`, `browser-smoke` and `merge-train/verified`, not the
   per-shard check names, so twelve shards need no ruleset change. Corrected the lesson that said otherwise.

## Decisions

- Twelve shards, not eleven. Eleven shards plan 31.8 min, and at the observed 1.31× on a slow hosted runner that is
  42 min. Twelve shards plan 29.2 min (38 min at 1.31×), which leaves room for a few days of suite growth (about 12 min
  of tests a day).
- No timeout raised, no test touched.
- Not scheduled: a recurring refresh of the table. It needs a job that downloads artifacts and opens a PR, which is
  new CI tooling for the owner to decide on (suggested on the PR).
- The four specs of #1846 (`TEST-FI01`-`04`) are not in the table yet: they landed in run 50943854889, which timed
  out. They took 10-29 s there, so the planner's mean weight (about 31 s) covers them.

## Commands and results

- `vereino-shard-plan.mjs update …` → `shard-plan: 682 file(s), 350.5 min in .ai/qa/shard-durations.json`.
- `show 10` → 35.0 min per shard; `show 11` → 31.8; `show 12` → 29.2.
- Leave-one-out worst shard per run, minutes. Ten shards: 36.8 38.8 35.5 38.1 36.0 36.3 34.9 38.9. Eleven: 32.9 36.0
  34.0 34.3 32.4 34.0 30.9 34.6. Twelve: 29.8 32.2 30.5 31.5 29.9 30.4 29.3 31.2.
- `node --test scripts/__tests__/ci-scope.test.mjs scripts/__tests__/vereino-shard-plan.test.mjs` (from
  `packages/app`) → 53 passed.
- `yarn verify` → `[verify] all 28 step(s) passed`.

## Files changed

- `packages/app/.ai/qa/shard-durations.json` (refreshed)
- `scripts/ci-scope.mjs`, `packages/app/scripts/__tests__/ci-scope.test.mjs` (`MAX_SHARDS` 12)
- `.github/workflows/ci.yml` (comments), `docs/ops/ci-runners.md` (shard counts, GitHub job load)
- `.ai/lessons/shard-plan-drift-runs-a-shard-into-the-playwright-timeout.md` (recurrence, ruleset correction)
- this run log

## Open problems / next steps

- CI of the PR runs the full suite on twelve shards only with `ci-full` or as a single-PR train; the next `main` push
  shows the real per-shard times.
- With `CI_SELF_HOSTED_SHARDS=2`, a run now puts 14 heavy jobs on GitHub (20-job limit). The owner may raise the
  variable to move shards to the server (docs/ops/ci-runners.md, "Tuning").
- Refresh the table about weekly, or automate it.
