# Run: PR #1835 — Renovate `@ai-sdk/google` 4.0.141 (merge-train-failed)

- **Trigger:** cezar `vereino-pr` run `4bfe7024`, 2026-12-21; PR #1835 (Renovate, no issue) carried `merge-train-failed`.
- **Branch:** `renovate/ai-sdk-google-4.x-lockfile`, worked on a detached HEAD at its origin tip (`db85f5c3d`), pushed with `git push origin HEAD:renovate/ai-sdk-google-4.x-lockfile` (no force, no rewrite).

## Steps

1. Duplicate guard: no other queued or running run for #1835.
2. Why the train failed: `merge-train/verdict` = failure, "broke a batch on its own", batch commit `0529f6db3` = `main` `bf9d37922` + PR head. In run 50772932171 the `gate` job failed in "Install dependencies": `YN0028 The lockfile would have been modified by this install, which is explicitly forbidden.` The install wanted to remove `"@ai-sdk/provider-utils@npm:5.0.91"`. The integration shards were cancelled or failed with it (no test ran).
3. Cause: #1834 (`@ai-sdk/cohere` → 4.0.98, on `main` since the PR was built) moved cohere off `provider-utils@5.0.91`; this PR moves google off it. Each lockfile kept the entry for the other, so the merged `yarn.lock` holds an orphan. Not caused by the PR's code; no code change.
4. `git merge origin/main` (4 commits, no conflict), then `yarn install --mode=skip-build`: removes exactly the 14 lines of the orphan entry, the same diff CI printed.
5. Lesson `.ai/lessons/sibling-lockfile-bumps-orphan-a-shared-entry.md`.
6. Ask First: none (no new dependency; the version bump itself is the Renovate PR, the lockfile change is only a prune).

## Results

- `yarn install --immutable --mode=skip-build`: passes after the prune.
- `yarn lessons:check`: valid. `yarn guard`: "No blocking findings."
- Integration tests not run locally: the change touches only `yarn.lock` (a pruned, unreferenced entry) and adds or edits no test.

## Open / next

- CI on the new head runs; the new commit clears the train's skip, and the merge train takes the PR when it is green.
