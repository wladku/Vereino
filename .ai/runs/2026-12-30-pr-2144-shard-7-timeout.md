# Run: PR #2144 — `integration (shard 7/12)` failed

- **Trigger:** cezar run `10afddbe-69f8-46fc-b574-58f2fc692ed3` (workflow `vereino-pr`, 2026-12-30), skill
  `om-auto-fix-pr`.
- **PR / issue / branch:** #2144 / #2128 / `fix/issue-2128-restore-reopen-text-names-wrong-role` (worked on a
  detached HEAD, pushed with `git push origin HEAD:<branch>`).

## Goal

Get the required check `integration (shard 7/12)` of CI run 52823619133 green without weakening any test.

## Steps and decisions

1. Duplicate guard: no other queued or running run for #2144 / #2128. The PR's head is in this repository (not a fork).
2. Read the check's annotations (the job log stays closed until the whole run completes):
   `Timed out waiting 3000s for the test suite to run`, `82 passed (50.0m)`, `1 did not run`; no test failed.
   The shard was stopped by the 50-minute Playwright global timeout (`PW_GLOBAL_TIMEOUT_MINUTES`).
3. Classified it as **infra** (runner load), not a defect of this PR:
   - two `main` CI runs in the same window (52815737183, 52815748642, 18:43–19:48 UTC) failed shards 1–6 the same
     way, while other `main` runs that day finished each shard in 37–53 minutes;
   - the PR adds only two page loads to `ISSUE-139` (the clock step), seconds, not minutes.
4. Merged `origin/main`: already up to date (main has not moved since the PR's base `30312dd5a`).
5. Re-ran the PR's integration test locally before pushing (result below). Pushing this log starts a fresh CI run,
   which is the retry of the timed-out shard.

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-139`: `2 passed (4.2m)`, exit 0 (the `ECONNREFUSED` lines at the end are indexer jobs after the test database stopped).

## Files changed

- `.ai/runs/2026-12-30-pr-2144-shard-7-timeout.md` (this log).

## Open problems / next steps

- If shard 7 times out again on a quiet runner, look at the shard's total duration on `main` (close to the 50-minute
  cap under load) instead of this PR.
