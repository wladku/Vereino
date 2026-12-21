---
title: "Two sibling lockfile bumps can merge cleanly and still orphan a shared entry"
modules: ["platform"]
areas: ["testing", "debugging"]
topics: ["yarn-lockfile", "renovate", "merge-train"]
---

# Two sibling lockfile bumps can merge cleanly and still orphan a shared entry

**Context**: PR #1835 (Renovate, `@ai-sdk/google` 4.0.137 → 4.0.141) was green on its own and 0 commits behind `main` when it was tested, but the merge train's batch (`main` at `bf9d37922` + the PR) failed `yarn install --immutable` in `gate` with `YN0028 The lockfile would have been modified`: the install wanted to delete `"@ai-sdk/provider-utils@npm:5.0.91"`. `main` had just taken #1834 (`@ai-sdk/cohere` → 4.0.98), which moved cohere off `provider-utils@5.0.91`. Google and cohere were the last two users of that entry; each Renovate lockfile kept it because the other still needed it, so neither diff removed it, and git merged the two `yarn.lock` files without a conflict.

**Problem**: A text-clean merge of `yarn.lock` is not a valid lockfile. Yarn prunes an entry only when nothing resolves to it, and that depends on the whole graph, not on either diff. Sibling bumps of one package family (`@ai-sdk/*`, `@typescript-eslint/*`, …) that share a transitive pin hit this whenever both drop the old pin; the PR's own CI cannot see it, only the merged result can.

**Rule**: After merging `main` into a dependency PR (or any branch that touches `yarn.lock`), run `yarn install --mode=skip-build` and commit what it changes in `yarn.lock`, then check with `yarn install --immutable --mode=skip-build`. When the train reports `gate` failing in "Install dependencies" with `YN0028` on a lockfile-only PR, that is the fix: merge `main`, let yarn prune the orphan, push a new commit (no hand edits of `yarn.lock`).

**Applies to**: `yarn.lock`, Renovate PRs, merge train batches (`merge-train-failed`), `om-auto-fix-pr` runs on dependency PRs.
