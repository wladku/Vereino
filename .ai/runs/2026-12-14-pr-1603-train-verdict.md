# Run: PR #1603 merge-train verdict (2026-12-14)

- **Goal and trigger:** cezar task (vereino-pr): PR #1603 has carried `merge-train-failed` again since 2026-12-14T14:04Z, although every PR check is green. Read the merge-train failure and fix it if it belongs to this PR.
- **PR / branch:** #1603, `fix/ci-bot-branches-hosted-runners`. No issue. Worked on a detached HEAD at `origin/fix/ci-bot-branches-hosted-runners`.

## Steps

1. Duplicate guard: no other queued or running run for #1603.
2. `merge-train/verdict` = failure on `f71ec1c89` points at the batch commit `b07275994` ("merge-train: batch #1603", base `bc65136fa`). CI run 49289824348 failed only `integration (shard 8/9)`. That shard runs on `ubuntu-latest` whatever this PR's runner expression says, because shard 8 > `CI_SELF_HOSTED_SHARDS`.
3. The failing test in both attempts was `TEST-SR08` (`facilities/TEST-SR08-billing-details-and-list.spec.ts:513`): `expect(await headings.count()).toBeGreaterThanOrEqual(2)` → `Received: 0`, right after `headings.first()` was visible on line 511.
4. Main's own CI run 49288855070 on the same base `bc65136fa` passed `TEST-SR08` in shard 8/9 at 13:01, five minutes before the batch. This PR changes only `.github/workflows/ci.yml` (the self-hosted runner expression), `scripts/check-ci-runners.mjs` and its test, `docs/ops/ci-runners.md` and a run log. None of these reaches the facilities module or the Playwright suite.
5. Merged `origin/main` (`bc65136fa`) into the PR head. No conflicts.
6. Ran `yarn test:integration:vereino --filter TEST-SR08` locally on the merged head (result below).

## Decision

The batch failure is not this PR's. `count()` does not retry, so it can sample the billing table while it re-renders. The likely trigger is the series links switching when `linkSeries` resolves. A follow-up issue records the race. The test is not changed here: it is outside this PR's scope (CI runners). The merge of main is the new commit the train asks for before it takes the PR again.

## Files changed

- `.ai/runs/2026-12-14-pr-1603-train-verdict.md` (this log); merge of `main`.

## Commands and results

- `gh run view 49289824348` → only `integration (shard 8/9)` failed: `TEST-SR08 … 1 failed, 71 passed`.
- `gh run view 49288855070` (main, `bc65136fa`) → success; `TEST-SR08` ✓ (21.8s) in shard 8/9.
- Local `yarn test:integration:vereino --filter TEST-SR08` on the merged head → `1 passed (1.8m)`.

## Open problems / next steps

- Follow-up issue for the non-retrying `count()` in `TEST-SR08` line 513.
- The merge train takes the PR again on the new head.
