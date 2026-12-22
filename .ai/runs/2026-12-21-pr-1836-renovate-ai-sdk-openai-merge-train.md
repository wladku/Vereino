# Run: `merge-train-failed` on the Renovate PR #1836 (`@ai-sdk/openai` 4.0.136)

- **Date:** 2026-12-21
- **Trigger:** cezar `vereino-pr` run 29469302 (`om-auto-fix-pr 1836`): the PR carries `merge-train-failed`
- **Issue / PR:** none / #1836
- **Branch:** `renovate/ai-sdk-openai-4.x-lockfile`, worked on as a detached HEAD at its origin tip and pushed with `git push origin HEAD:renovate/ai-sdk-openai-4.x-lockfile`

## Goal

Find out why the merge train failed on #1836 and fix it without force-pushing or rewriting history.

## Steps

1. Duplicate guard: no other queued or running run for #1836.
2. PR: Renovate, same repository (not a fork), diff `yarn.lock` only. Head `d2eaee8b0` has `merge-train/verdict` = failure, pointing at batch commit `68163b535` ("merge-train: batch #1836", on top of `main` `13d1751df`).
3. Batch CI run 50795423425: `gate` and integration shards 1 and 2 failed at `yarn install --immutable` with `YN0028`, and the rest were cancelled. The lockfile diff Yarn wanted: merge `"@ai-sdk/openai@npm:4.0.136"` and `"@ai-sdk/openai@npm:^4.0.50"` into one entry, and drop the now-unused 4.0.132 entry (and `@ai-sdk/provider-utils` 5.0.90). The text merge of the PR's lockfile with `main` had left two entries resolving to the same version.
4. Merged `origin/main` into the detached head (no conflicts) and amended that local, unpushed merge commit to add the sign-off. The merged `yarn.lock` showed the same three `@ai-sdk/openai` entries.
5. `yarn install` rewrote `yarn.lock` (+1 −13), exactly the diff from the batch log. Then `yarn install --immutable` passed.
6. Added the lesson `text-merged-yarn-lock-fails-immutable-install`.

## Decisions

- No hand edit of `yarn.lock`: Yarn wrote it, and the result matches the CI log line for line.
- No package changes beyond the PR's own bump: the dedupe only removes entries that no descriptor uses any more.
- No integration test was changed or named by CI (the failure was the install step), so none was run locally. The full suite runs again on the next batch.

## Files changed

- `yarn.lock` (Yarn dedupe after merging `main`)
- `.ai/lessons/text-merged-yarn-lock-fails-immutable-install.md`
- `.ai/runs/2026-12-21-pr-1836-renovate-ai-sdk-openai-merge-train.md`

## Commands and results

- `yarn install` → Done with warnings (the existing `playwright-core` peer warning); `yarn.lock` 1 insertion, 13 deletions
- `yarn install --immutable` → passed
- `yarn guard`, `yarn lessons:check` → see the PR comment

## Open problems / next steps

- The train retries #1836 on the new head. It is still worth asking whether the train should run `yarn install` on a batch whose lockfile changed (left to the owner; not changed here).
