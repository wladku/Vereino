# Run log — #1705 integration shards outgrew the duration plan

- **Trigger**: cezar `vereino-issue` run `a908e84b-f899-4078-8f2e-ee0869a4bb65`, issue #1705 labelled `cezar` by the owner (2026-12-17).
- **Issue**: https://github.com/wladku/Vereino/issues/1705
- **Branch**: `fix/issue-1705-integration-shards-duration-plan`
- **Skill**: `om-auto-fix-issue` with the repo-local override (claim by run).
- **Spec**: none (CI tooling fix, `direct` route).

## Goal

Shard 6 of a merge-train batch (run 50030743558) hit the 50 min Playwright global timeout with no failing test. Refresh the
duration table and decide whether nine shards keep each one well under `PW_GLOBAL_TIMEOUT_MINUTES` (50) with headroom
for runner variance. Do not raise the timeout or weaken tests.

## Steps

1. Duplicate guard: no other queued or running run for 1705. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Found that the table had already been refreshed that morning from one run (49980967234, PR #1685), and the next green
   `main` run on it (50030690311) still measured 25.5-45.9 min of tests per shard against 31.4 planned.
3. Downloaded every shard's `results.json` of six green full runs (pushes to `main` and `merge-train/batch`):
   49980967234, 50012195341, 50012233383, 50030690311, 50054381729, 50067425531 (283-329 min of tests each, 616-623
   files, one worker per shard).
4. Cross-validated plans (`planShards`) against the measured per-file times of each run:

   | Shards | Table from one other run: mean / worst shard | Table = mean of the other five runs: mean / worst |
   |---|---|---|
   | 9 | 37.1 / 47.2 min | 35.8 / 37.7 min |
   | 10 | 32.8 / 35.5 min | 32.4 / 34.7 min |
   | 11 | 30.0 / 32.4 min | 29.5 / 31.4 min |
   | 12 | 27.4 / 29.5 min | 27.3 / 29.0 min |

5. `durationsFromReports` now averages each file over the reports that hold it (one run's shard reports hold each file
   once, so a single run behaves as before); unit test added, the old test keeps the per-report sum of split suites.
6. `MAX_SHARDS` 9 → 10 in `scripts/ci-scope.mjs` (the full-suite matrix); test constant `ALL` updated.
7. Refreshed `packages/app/.ai/qa/shard-durations.json` from the 54 reports of the six runs: 623 files, 309.8 min,
   `show 10` plans 31.0 min per shard. Every spec on disk is in the table; ten shards cover the 623 specs exactly once.
8. Updated the `ci.yml` comment above `integration-shard`, `docs/ops/ci-runners.md` and `docs/ops/github-settings.md`
   (shard names `N/10`), and lesson `shard-plan-drift-runs-a-shard-into-the-playwright-timeout` (refresh from several
   runs, recurrence numbers).

## Decisions

- **Ten shards, not nine or eleven.** Nine shards with an averaged table keep the worst shard near 38 min on the
  measured runs, and a slow runner (the issue's 341 min suite) pushes that past 41 min; ten keep it near 35 (about 38 on
  a slow runner), 12+ min under the cap. Eleven would add a job for 3 min more headroom. The extra shard runs on
  `ubuntu-latest` (`CI_SELF_HOSTED_SHARDS` stays 4, so the 8 server slots still take two runs at once); a full run now
  has about 10 heavy GitHub jobs, which two runs at a time just fit into the 20-job limit.
- **Mean over runs instead of one run.** The per-file times vary between runs and runners far more than the drift of
  new files; one run's table was the main error source (47 vs 38 min worst shard at nine shards).
- **No scheduled refresh in this PR.** A scheduled job that rewrites the table would have to push a branch and open a PR
  as a bot (new workflow, token permissions): proposed as a follow-up for the owner instead.
- Timeout and tests untouched.

## Files changed

- `packages/app/scripts/vereino-shard-plan.mjs`, `packages/app/scripts/__tests__/vereino-shard-plan.test.mjs`
- `scripts/ci-scope.mjs`, `packages/app/scripts/__tests__/ci-scope.test.mjs`
- `packages/app/.ai/qa/shard-durations.json`
- `.github/workflows/ci.yml` (comments only)
- `docs/ops/ci-runners.md`, `docs/ops/github-settings.md`
- `.ai/lessons/shard-plan-drift-runs-a-shard-into-the-playwright-timeout.md`

## Commands and results

- `node --test scripts/__tests__/ci-scope.test.mjs scripts/__tests__/vereino-shard-plan.test.mjs` → 53 pass, 0 fail
  (first run before fixing `ALL`: 7 ci-scope tests failed on the nine-element shard list, as expected).
- `node scripts/vereino-shard-plan.mjs update <54 results.json>` → `623 file(s), 309.8 min`; `show 10` → 31.0 min each.
- `yarn verify` → exit 0 (every step, including `test:scripts` at 100 % coverage and `build`).
- `yarn guard` → no blocking findings; one warning: `.github/workflows/ci.yml` changed (comments only).
- Integration tests: no spec file added or edited; none run locally. The real check is the PR's own full CI run
  (`ci.yml` changed, so the scope is the full suite on ten shards).

## Open problems / next steps

- Confirm on the PR's CI run and the next batches that every shard stays near 31-36 min.
- Follow-up for the owner: a scheduled refresh of `shard-durations.json` (e.g. weekly, from the last few full runs).
