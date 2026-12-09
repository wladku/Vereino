# Run — PR #1333: integration check cancelled while waiting for runners

- **Trigger:** cezar task `vereino-pr` (om-auto-fix-pr), 2026-12-09: PR #1333 labelled `merge-train-failed`, required check `integration` failed.
- **Issue / PR / branch:** #1329 / #1333 / `fix/issue-1329-invitation-resend-club-origin` (worked on a detached HEAD, pushed with `git push origin HEAD:<branch>`).

## Steps

1. Duplicate guard: no other queued or running run for #1333 / #1329.
2. PR is not a fork head; author `wladku` (OWNER).
3. CI run 48382326862 on head `75d970659`: every `integration (shard n/9)`, `browser-smoke`, `image-smoke` and `perf` job has `runnerName: null` and no steps — they never got a self-hosted runner and were cancelled at 20:25 together with `gate` (run cancelled by the owner during the runner rework of #1336/#1351/#1385). The `integration` aggregate job then reported failure. No test ran, so no test failed.
4. `origin/main` had not advanced since the last merge (`git merge origin/main` → already up to date); nothing to merge.
5. Local check on the unchanged head: `yarn test:integration:vereino --filter ISSUE-1329` → 2 passed (2.0m).
6. Committed this log to give the train a new head and a fresh CI run.

## Decisions

- No code change: the failure is infrastructure (jobs never scheduled), not a defect of the PR.
- A new commit instead of a manual rerun, so the run log required for every autonomous run lands with it.

## Files changed

- `.ai/runs/2026-12-09-pr-1333-ci-rerun-after-runner-queue.md` (this file)

## Open problems / next steps

- CI on the new head, then the merge train. Not merged by this agent.
