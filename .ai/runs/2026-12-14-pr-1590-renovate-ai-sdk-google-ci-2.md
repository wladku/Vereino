# Run: red `integration (shard 1/9)` and `(shard 2/9)` on the Renovate PR #1590 (`@ai-sdk/google` 4.0.136)

- **Date:** 2026-12-14
- **Trigger:** cezar `vereino-pr` run 0abcd0f1 (`om-auto-fix-pr 1590`) after the required checks `integration (shard 1/9)`
  and `integration (shard 2/9)` of run 49212215022 failed
- **Issue / PR:** none / #1590
- **Branch:** PR head `renovate/ai-sdk-google-4.x-lockfile` (`06310349`, checked out on a detached HEAD; nothing pushed);
  this log on `docs/pr-1590-renovate-ci-recheck`
- **Earlier run:** 4286633e, log `2026-12-14-pr-1590-renovate-ai-sdk-google-ci.md` on #1594 (head 4.0.134)

## Goal

Find out whether the two red shards on the 4.0.136 head come from the lockfile bump, and get the required checks green
without changing anything that is not broken.

## Steps

1. Duplicate guard: the only other run for #1590 is 4286633e (status done, created earlier); no queued or running one.
2. The PR head is 0 commits behind `origin/main`, so there was nothing to merge in. Diff against `main`: `yarn.lock`
   only, `@ai-sdk/google` 4.0.130 → 4.0.136 and a new `@ai-sdk/provider-utils` 5.0.90. No Ask First item.
3. Read both job logs of run 49212215022:
   - shard 1 (job 151396330832): 67 passed, 12 failed, 3 skipped. At 05:01:31.37 UTC every app database connection
     ends with `Connection terminated unexpectedly`; the following tests fail with
     `apiRequestContext.post: connect ECONNREFUSED 127.0.0.1:5785`, and the cleanup step prints
     `(HTTP code 404) no such container`.
   - shard 2 (job 151396330795): 78 passed, 3 failed. Same moment, 05:01:31.37 UTC, `Connection terminated
     unexpectedly`, then `connect ECONNREFUSED 127.0.0.1:33293` (PostgreSQL) and `127.0.0.1:5282` (app).
   Two shards losing their Testcontainers PostgreSQL in the same second, with no test or app error before it, is the
   runner hook of #1593 (still open), not the bump (lesson
   `database-drop-at-the-same-moment-in-several-jobs-is-runner-infra`, #1594).
4. Shards 3–9 of the same run were still queued (the runner queue was backlogged; jobs of other runs started up to
   06:09 UTC), so `gh run rerun --failed` was not possible yet: it needs the run to finish.
5. Ran CI-named tests locally on the PR head (`06310349`), one id per run, `yarn test:integration:vereino --filter <ID>`:
   - `TEST-O05` (shard 2): 1 passed (2.2m)
   - `TEST-O14` (shard 2): 1 passed (2.2m)
   - `E06-S19` (shard 1): 1 passed (2.0m)
   - `ISSUE-1153` (shard 1): 1 passed (2.0m)
   The earlier run had already passed `TEST-PR08`, `ISSUE-1311` and `ISSUE-1125-web-push-reminders` on the 4.0.134
   head.

## Decisions

- No code change and no push to `renovate/ai-sdk-google-4.x-lockfile`: the failure is infrastructure (#1593), the branch
  is current with `main`, and a push would restart nine bot-branch shards that remove each other's databases again.
- Did not cancel the queued run to rerun it sooner: shards 8 and 9 were already running, and a cancel would throw that
  work away for no gain over waiting.
- This log goes in a separate docs PR because the PR branch must not be pushed.

## Files changed

- `.ai/runs/2026-12-14-pr-1590-renovate-ai-sdk-google-ci-2.md` (this log)

## Open problems / next steps

- Run 49212215022 finished at 07:21 UTC: shards 3–9 and the other jobs passed, only shards 1 and 2 were red. I reran
  only the failed jobs (`gh run rerun 49212215022 --failed`, attempt 2, started 07:21 UTC). My CI wait budget was used
  up, so I did not watch the rerun. A shard may fail the same way again while #1593 is open; if so, rerun the failed
  jobs again after the run finishes, and don't push to the branch.
- Merging stays with the merge train.
