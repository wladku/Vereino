# Run log — PR #1011 merge-train-failed (shard 4 timeout)

- **Goal / trigger:** cezar `vereino-pr` run on PR #1011 (issue #1003), labelled `merge-train-failed` because the required check `integration` failed (`om-auto-fix-pr`).
- **Branch:** `feat/issue-1003-coach-moves-single-training`, worked on a detached HEAD at its origin tip `1cb049d8`.

## Steps

1. Duplicate guard: no other queued or running run for PR #1011.
2. PR is not a fork (`isCrossRepository: false`).
3. CI run 46699031316: the aggregate `integration` failed only because `integration (shard 4/8)` was **cancelled** at its 45 min `timeout-minutes` (17:55–18:40 UTC). Tests 1–59 of 65 had passed; test 60 was running. No test failed.
4. Shard 4 holds facilities and foundation specs; it contains none of this PR's tests (`ISSUE-1003-coach-moves-series-session`, `TEST-489`, `TEST-A11` run in other shards, all green on this head).
5. `main`'s own shard 4 took 28–41 min in the last six runs and was cancelled at 45 min once (run 46645217408). Already tracked by #1009 (`ci: integration shard 4 runs at its 45 min timeout`).
6. `git merge origin/main`: already up to date (the head already contains `b9daa20d`).

## Decisions

- Classified as **infra (shard timeout)**, not a defect of the PR: no code change.
- No local integration run: no test or code of the PR changed in this run, and every test it adds or edits passed in CI on this exact tree.
- This log is the only commit; pushing it starts a fresh CI run, which clears `merge-train-failed` when green (SDLC.md, merge train).

## Files changed

- `.ai/runs/2026-12-01-pr-1011-shard-4-timeout.md` (this log)

## Open problems / next steps

- #1009: add a ninth shard or rebalance shard 4 so it is not cancelled again.
