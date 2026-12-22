# Run: PR #1856 — integration shard 7 timed out

- **Trigger:** cezar `vereino-pr` run: the required check `integration (shard 7/10)` of PR #1856 concluded FAILURE after 56 min (CI run 50851544581, job 156951724121).
- **Issue / PR / branch:** #1846 / #1856 / `feat/issue-1846-bulk-family-invitation`. Worked on a detached HEAD at `origin/feat/issue-1846-bulk-family-invitation` and pushed with `git push origin HEAD:feat/issue-1846-bulk-family-invitation`.
- **Skill:** `om-auto-fix-pr` (CI stabilization only; the PR already carries `qa-approved`).

## Steps

1. Duplicate guard: no other queued or running run for 1856 / #1846.
2. Read the shard 7 log: `Timed out waiting 3000s for the test suite to run`, `90 passed (50.0m)`, `2 did not run`, and the interrupted `ISSUE-1123-web-push-06`. No test failed: Playwright's 50 min global cap (`PW_GLOBAL_TIMEOUT_MINUTES`) stopped the shard.
3. Cause (lesson `shard-plan-drift-runs-a-shard-into-the-playwright-timeout`): the files of shard 7 took 48.2 min of tests against 30.3 planned by `packages/app/.ai/qa/shard-durations.json` (last refreshed in #1713). Seven files ran in this shard without a table entry, so the planner weighed each at the mean of about 30 s. They really took 22-81 s each: TEST-OA06, ISSUE-1801, TEST-EX06, ISSUE-1796, TEST-ST06, TEST-PD14 and TEST-PD04. The PR's four new spec files (TEST-FI01-04) reshuffled the longest-first plan; none of them ran in shard 7. The PR's code slowed nothing down.
4. Merged `origin/main` (one commit, a `yarn.lock` dependency bump; no conflicts) with a signed-off merge commit.
5. Downloaded the `playwright-report-shard-*` artifacts of six green full runs of 2026-12-21: `main` pushes 50849407093, 50830746549, 50830729330 and 50795343941, and `merge-train/batch` pushes 50830809928 and 50818238187. That is 60 reports, 678 files each, 327-382 min of tests per run. Ran `node scripts/vereino-shard-plan.mjs update <60 results.json>`.
6. Cross-validated: for each of the six runs, I planned with the table built from the other five and measured that run's real times.

## Decisions

- No test, timeout or shard count changed (never green by weakening a check). The fix is the refreshed table.
- Stayed on ten shards. The refreshed table plans 35.9 min per shard, above the lesson's "about 32 min" mark. But leave-one-out puts at most 39.3 min on the worst of ten shards, 10.7 min under the cap. Raising `MAX_SHARDS` renames every required check `integration (shard i/n)`, which is a branch-protection change for the owner. That is out of scope for a PR fix (flagged in the PR comment).

## Commands and results

- `node scripts/vereino-shard-plan.mjs update …` → `shard-plan: 678 file(s), 358.8 min`; `show 10` → `35.9 min` per shard; `show 11` → `32.6 min`.
- Leave-one-out worst shard, ten shards: 37.5 / 33.9 / 39.3 / 35.9 / 38.1 / 38.8 min; eleven shards: 34.0 / 31.2 / 36.1 / 32.6 / 34.1 / 35.0 min.
- `yarn test:integration:vereino --filter ISSUE-1123` (the file that did not finish) → `7 passed (2.6m)`, exit 0.
- `yarn format:check` → `4440 Vereino file(s), 0 unformatted`.

## Files changed

- `packages/app/.ai/qa/shard-durations.json` (refreshed)
- `.ai/lessons/shard-plan-drift-runs-a-shard-into-the-playwright-timeout.md` (recurrence)
- this run log, plus the merge of `main`

## Open problems / next steps

- CI on the pushed head must confirm all ten shards.
- The suite grows about 12 min of tests a day. The table needs a refresh about weekly; a scheduled refresh, or an eleventh shard with the owner's branch-protection update, would stop these recurrences.
