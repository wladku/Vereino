---
title: "A yarn.lock merged as text can fail yarn install --immutable; run yarn install after merging main into a lockfile PR"
modules: ["platform"]
areas: ["architecture", "testing"]
topics: ["merge-train", "yarn-lock", "renovate", "dependencies"]
---

# A yarn.lock merged as text can fail yarn install --immutable; run yarn install after merging main into a lockfile PR

**Context**: Renovate PR #1836 (`@ai-sdk/openai` 4.0.136, `yarn.lock` only) was green on its own, but the merge-train batch built on top of `main` (run 50795423425, 2026-12-21) failed in `gate` and every integration shard at `yarn install --immutable` with `YN0028` (the lockfile would be modified). `main` by then held `"@ai-sdk/openai@npm:4.0.136"` and `"@ai-sdk/openai@npm:^4.0.50"` (still at 4.0.132) as two entries. The PR merged its own entry for `^4.0.50` → 4.0.136 into that file as text, so the result had two entries resolving to the same version. Yarn wants one merged key (`"@ai-sdk/openai@npm:4.0.136, @ai-sdk/openai@npm:^4.0.50"`) and drops the now-unused 4.0.132 and `provider-utils` 5.0.90 entries. The train then marked the PR `merge-train-failed` ("broke a batch on its own").

**Problem**: Git merges `yarn.lock` line by line. With no conflict, the merged file can still be one that Yarn would write differently: duplicate descriptors for one resolution, or orphaned entries. The PR's own CI runs on the PR's merge ref, which can be older than the batch, so it does not show this. Only the batch's `--immutable` install does.

**Rule**: When a batch or CI run fails at `yarn install --immutable` with `YN0028` on a lockfile PR, merge `origin/main` into the PR and run a plain `yarn install`. Commit the `yarn.lock` Yarn writes (it must be exactly the diff the `YN0028` log printed), check it with `yarn install --immutable`, then push. Do the same after any merge of `main` that touches `yarn.lock` on either side. Never hand-edit the lockfile beyond the resolution the PR already makes.

**When the merge conflicts in `yarn.lock`** (the same PR again later the same day, after `main` added its own `@ai-sdk/openai@npm:4.0.136` entry and bumped `provider-utils`): do not resolve the hunks. Take `main`'s file (`git checkout --theirs yarn.lock`), re-apply only the PR's resolution (here: add `@ai-sdk/openai@npm:^4.0.50` to the existing 4.0.136 key and drop its 4.0.132 entry), run `yarn install` so Yarn prunes the orphans (`provider-utils` 5.0.90), and confirm `git diff origin/main -- yarn.lock` shows only that change and `yarn install --immutable` passes.

**Applies to**: `yarn.lock`, Renovate and dependency PRs, merge-train batches (`merge-train/**`), `om-auto-fix-pr` runs on `merge-train-failed` PRs.
