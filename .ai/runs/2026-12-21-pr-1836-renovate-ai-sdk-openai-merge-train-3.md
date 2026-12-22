# Run: PR #1836 — merge `main` into the Renovate `@ai-sdk/openai` lockfile branch (third pass)

- **Goal and trigger:** cezar task `d4adfe26-7245-42bb-9921-df0e6da2210f` (workflow `vereino-pr`): PR #1836 (Renovate, `@ai-sdk/openai` 4.0.132 → 4.0.136, lockfile only, no issue) conflicted with `main` again after later merges; merge `main` in without rewriting history, never merge the PR.
- **Branch:** `renovate/ai-sdk-openai-4.x-lockfile`, worked on a detached HEAD at its origin tip `d34303e7d`, pushed with `git push origin HEAD:renovate/ai-sdk-openai-4.x-lockfile`.

## Steps

1. Duplicate guard: no other queued or running run for #1836.
2. Claimed the PR (`in-progress` label + claim comment).
3. `git merge origin/main`: `yarn.lock` conflicted on `@ai-sdk/provider-utils` (the branch had 5.0.91, `main` had moved to 5.0.90 and 5.0.93 with the sibling Renovate bumps #1833, #1835).
4. Resolution as in the second pass (lesson `text-merged-yarn-lock-fails-immutable-install`): took `main`'s `yarn.lock`, re-applied only this PR's change (`@ai-sdk/openai@npm:^4.0.50` joins `main`'s existing `4.0.136` key, the `4.0.132` entry goes), ran `yarn install`, which pruned the orphans `@ai-sdk/provider-utils@npm:5.0.90` and `@ai-sdk/provider@npm:4.0.40`.

## Decisions

- No hand-merge of conflict hunks: rebuilding from `main`'s lockfile keeps the diff to this PR's one resolution and lets Yarn decide what is orphaned.
- No new lesson: the existing records `text-merged-yarn-lock-fails-immutable-install` and `sibling-lockfile-bumps-orphan-a-shared-entry` already describe this exact path.

## Files changed (against `main`)

- `yarn.lock` (+1 −36), this run log.

## Commands and results

- `yarn install` ✅, `yarn install --immutable` ✅ (see the PR comment for `yarn guard` and the other checks).

## Open problems / next steps

- PR CI runs on the new head; once green, the merge train takes #1836. Merging stays with the train.
