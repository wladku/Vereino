# Run: red `integration (shard 1/9)` on the Renovate PR #1590 (`@ai-sdk/google` 4.0.134)

- **Date:** 2026-12-14
- **Trigger:** cezar `vereino-pr` run 4286633e (`om-auto-fix-pr 1590`) after the required check `integration (shard 1/9)` failed
- **Issue / PR:** none / #1590
- **Branch:** `renovate/ai-sdk-google-4.x-lockfile` (detached HEAD at its origin tip, pushed with `git push origin HEAD:…`)

## Goal

Find out whether the shard 1 failure comes from the lockfile bump or is shared with the sibling Renovate PRs, and get
the PR's required checks green without changing anything that is not broken.

## Steps

1. Duplicate guard: no earlier queued or running run for #1590 (959456c3 works on #1589, 87f40fc3 on #1584).
2. Read the shard 1 log of run 49185537629 (job 151324467929): 73 passed, 6 failed. The six failures start at test 77
   (`TEST-PR08`): at 01:43:09 UTC every database connection of the app ends with `Connection terminated unexpectedly`,
   the next `yarn mercato` call gets `connect ECONNREFUSED 127.0.0.1:<pg port>`, the app's queue worker exits, and the
   remaining five tests fail within 100 ms with `ECONNREFUSED 127.0.0.1:5998`. The Testcontainers PostgreSQL container
   was gone; no test or app error came before it.
3. Compared with other CI jobs of the same night. The database drops at the same wall-clock moment in unrelated runs:
   01:03:17 (merge-train/batch run 49185334260, shard 1) and 01:03:33 (#1589 run 49185506260, shard 1);
   01:43:09 (#1590, this PR); 02:51:45 (#1584 run 49197382012 and `feat/issue-1568-…` run 49196730657, shard 1).
   `feat/issue-1551-…` (run 49187751252) passed the same tests `TEST-N16` → `TEST-PR08` at 01:38 on the same base.
   Conclusion: a host-level event on the build server ends the containers of every running job at once; the lockfile
   bump is not involved. The sibling run 959456c3 reached the same conclusion on #1589 (`no such container`).
4. Cause: #1593 (filed by the owner's account at 03:03 UTC the same night). The `job-completed.sh` hook of a
   bot-branch job force-removes every container of the shared rootless Docker daemon created since that job started,
   so the first finished shard of a Renovate run removes the PostgreSQL containers of the shards still running. My
   first guess (an OOM kill inside the shared CI slice) was wrong and is dropped.
5. The PR head already contains the latest `main` (0 commits behind), so no base merge was needed (and AGENTS.md
   forbids merging `main` only to rerun CI). Diff: `yarn.lock` only, `@ai-sdk/google` 4.0.130 → 4.0.134 and
   `@ai-sdk/provider-utils` 5.0.89; no Ask First item.
6. Ran the CI-named tests locally on the PR head, one id per run (results below).

## Decisions

- No code change on #1590: the failure is infrastructure (#1593).
- No push to `renovate/ai-sdk-google-4.x-lockfile`: a new push starts nine bot-branch shards again, which remove each
  other's databases; #1593's workaround is `gh run rerun --failed` after the run finishes. So this log and the lesson
  go to `main` through a separate docs PR instead of the Renovate branch.

## Files changed

- `.ai/runs/2026-12-14-pr-1590-renovate-ai-sdk-google-ci.md` (this log)
- `.ai/lessons/database-drop-at-the-same-moment-in-several-jobs-is-runner-infra.md`

## Commands and results

- `yarn install --immutable`: done (1 package added, warnings only).
- `yarn test:integration:vereino --filter TEST-PR08`: 1 passed (2.0m).
- `yarn test:integration:vereino --filter ISSUE-1311`: 4 passed (2.4m).
- `yarn test:integration:vereino --filter ISSUE-1125-web-push-07`: `Error: No tests found.` (the filter matches file
  names, not test titles); rerun as `--filter ISSUE-1125-web-push-reminders`: 1 passed (2.0m).
- `yarn lessons:check`: catalog valid. `yarn guard`: no blocking findings.

## Lessons

- New: `.ai/lessons/database-drop-at-the-same-moment-in-several-jobs-is-runner-infra.md`.

## Outcome

- 04:14 UTC: after run 49185537629 finished (all other shards and `image-smoke` green), `gh run rerun --failed`
  restarted shard 1.
- 04:25 UTC: Renovate rewrote the branch to `@ai-sdk/google` 4.0.136 (head `06310349`, still on top of `main`), which
  cancelled the rerun and started a fresh CI run (49212215022 and siblings). The CI wait budget of this run ended there.

## Open problems / next steps

- The fresh run on `06310349` is nine bot-branch shards again; until #1593 is fixed on the CI host (owner action) a
  shard may fail the same way. Then rerun only the failed jobs after the run finishes (`gh run rerun <run> --failed`).
- The 4.0.136 head was not tested locally by this run (lockfile-only patch bump like 4.0.134).
- The merge train merges #1590 once its required checks are green.
