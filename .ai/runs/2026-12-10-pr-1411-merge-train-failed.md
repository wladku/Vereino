# Run: re-arm PR #1411 after a failed merge-train batch

- **Trigger:** cezar task `d5288b47` (workflow `vereino-pr`, skill `om-auto-fix-pr`): PR #1411 (issue #1408) carries `merge-train-failed`; find why and fix it on the PR branch.
- **Branch:** `ci/issue-1408-heavy-jobs-by-path` (worked on a detached HEAD at its origin tip, pushed with `git push origin HEAD:ci/issue-1408-heavy-jobs-by-path`).

## Steps

1. Duplicate guard: no other queued/running run for #1411/#1408.
2. Verdict status on head `bca38a80a` pointed at batch commit `0de8201db` (`merge-train: batch #1411`, base `bf3f43f22`). Its CI run `48557259844` failed in `integration (shard 1/9)` only; every other job passed, including the four heavy jobs this PR gates by path (a `merge-train/**` push runs all of them).
3. Shard 1 failed before any test, in `npx playwright install --with-deps chromium`:
   `E: Unable to locate package fonts-unifont … Package 'fonts-freefont-ttf' has no installation candidate … Installation process exited with code: 100`.
   It ran on Hosted Compute Agent `20261207.648` (image ubuntu-26.04 `20261207.23.1`), whose apt has no package sources. The passing shards ran on agent `20261111.635`. This is the known infrastructure failure tracked in #1414, not this PR's change.
4. The train skips a PR whose head broke a batch until a new commit is pushed, so merged `origin/main` into the branch (clean, no conflicts) as the new commit.

## Decisions

- No change to the Playwright install step here: fixing #1414 is a separate workflow change that needs the owner's approval, and it falls outside #1408's scope. If the train lands on the broken agent again, the batch fails again for the same reason.

## Validation (local, after the merge)

- `node --test packages/app/scripts/__tests__/ci-heavy-jobs.test.mjs`: 16 pass, 0 fail.
- `EVENT_NAME=pull_request node scripts/ci-heavy-jobs.mjs origin/main HEAD`: all four jobs `true` (the PR changes `ci.yml`).
- `yarn test:scripts`: 1014 pass, 0 fail, coverage 100 % lines/branches/functions.
- `yarn ci-runners:check`, `spec-changelogs:check`, `lessons:check`, `secrets:check`: pass.
- No integration test is added or changed by the PR, so none was run locally.

## Files changed

- Merge of `main`; this run log.

## Open problems / next steps

- #1414 (hosted agent `20261207.648` without apt sources) still exists and can fail any batch.
