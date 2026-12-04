# Run: red `integration` on PR #1134 after the owner approved `web-push` (#1123)

- **Trigger:** cezar `vereino-pr` run `8dd63440-1d2a-4472-816d-77997a3783da` (om-auto-fix-pr). The required check `integration` failed on `d230a572` after the owner added `guard-approved` (Q-WP01, `web-push` 4.0.0) and reran `gate`.
- **Issue / PR / branch:** #1123 / #1134 / `feat/issue-1123-push-subscriptions-phase-1`. I worked on a detached HEAD at its `origin` tip and pushed with `git push origin HEAD:<branch>`.

## Steps

1. Duplicate guard: no other queued or running `vereino-pr` run for 1134 or 1123. Claimed the PR with a `🤖` comment.
2. Read CI run 47207327502 on `d230a572`. Every job (`changes`, `gate`, `pr-title`, `ops-lint`, `dependency-review`, all integration shards, `browser-smoke`, `image-smoke`, `vps-smoke`, `perf`, `enterprise-overlay`) was **cancelled** at 21:34:53, about 4.5 minutes after the run started. The aggregator job `integration` then ran and failed with `changes: cancelled (code=); integration shards: cancelled`. No test ran, so no test failed.
3. Compared the last green head `1394bda5` with `d230a572`: the only difference is the merge of `main` `daf120c4` (#1120: Dockerfile, deploy docs, `check-dockerfiles`). That change is already green on `main`, and it touches no file of this PR.
4. `origin/main` was 0 commits ahead of the PR head, so there was nothing to merge.
5. Committed this log. The push starts a fresh CI run on the new head.

## Decisions

- No code change: the red check is a cancelled run (infra), not a defect. I did not weaken or skip any check.
- I pushed a commit instead of rerunning the old run. The repository requires a committed run log anyway, and the merge train judges the checks of the newest head.
- I did not touch `guard-approved`, the merge-train statuses or the labels the train owns.

## Files changed

- `.ai/runs/2026-12-03-pr-1134-rerun-cancelled-ci.md` (this file)

## Commands and results

- `gh api repos/wladku/Vereino/actions/runs/47207327502/jobs`: every job `cancelled`, `integration` `failure` (aggregator).
- `git diff --stat 1394bda5 d230a572`: 11 files, all from #1120 on `main`.
- `git rev-list --count origin/feat/issue-1123-push-subscriptions-phase-1..origin/main`: `0`.

## Open problems / next steps

- The fresh CI run must go green. The result goes in a PR comment.
- `needs-qa` / `risk-high`: the owner's manual QA is still needed before the train merges the PR.
