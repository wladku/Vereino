# Run: PR #2014 — failed `integration (shard 11/12)` and `merge-train-failed`

- **Trigger:** cezar `vereino-pr` run `2e512c9e-b16f-4186-a0a5-ca75689e4951`, 2026-12-25, `om-auto-fix-pr 2014`.
- **Issue / PR:** #1953 / #2014, branch `feat/issue-1953-access-restriction-cause` (worked on a detached HEAD at
  `origin/feat/issue-1953-access-restriction-cause`, pushed with `git push origin HEAD:<branch>`).

## Steps
1. Duplicate guard (`/api/v1/runs`): no other queued or running run for 2014/1953; this run is the only one.
2. PR is not from a fork (`isCrossRepository: false`), author `wladku` (OWNER). Claimed it: assignee, `in-progress`,
   `🤖` comment.
3. Base: `origin/main` has no commits beyond the PR's merge base (`git rev-list --count HEAD..origin/main` = 0), so
   there was nothing to merge.
4. Failed check `integration (shard 11/12)` (run 51797173930, job 160133839550): the job waited for a runner from 14:07Z
   to 15:52Z. The step `Run yarn test:integration:vereino --shard 11/12` has no conclusion, no log blob was kept
   (`BlobNotFound`), and no `playwright-report-shard-11` artifact was uploaded. The check annotation reads: "The hosted
   runner lost communication with the server." The aggregate `integration` failed only because of that shard.
5. Checked what the PR changes for shard 11: `playwright test --list --shard 11/12` gives 48 spec files (people,
   pilot_register, platform). None uses the new `access-state-probe`; its only user is `ISSUE-1953` (another shard,
   which passed). The only change in shard 11's shared fixture (`_fixtures/pilot-register.ts`) is the added
   `restrictionCause` field on the `ClubAccessState` type and the new `setAccessStateAsJob` helper, which the shard does not
   call. Nothing in the diff can hang a shard-11 test.
6. Owner approval for the migration is recorded on #1953 (owner comment, 2026-12-25 12:59Z).

## Decisions
- **Infrastructure failure, not a code defect:** the runner died, and no test reported a failure. There is no code to fix,
  and no test was weakened or skipped.
- **Push this run log instead of only rerunning the job:** the repository requires the run log to be committed. The push
  starts a fresh full CI run on a new runner, and the merge train picks up a new head.
- No local integration run: this run pushes no code change, and the failure named no test.

## Files changed
- `.ai/runs/2026-12-25-pr-2014-shard-11-runner-lost.md` (this log).

## Open problems / next steps
- The new CI run must go green, including shard 11. If shard 11 fails again with a test result, fix that test's cause
  on the PR branch.
- The PR keeps `needs-qa`: the banner, the lapsed page and the notices changed what users see.
