# Run: PR #1836 — merge main again, yarn.lock conflict

- **Goal / trigger:** cezar `vereino-pr` run (`om-auto-fix-pr 1836`). The merge train reported the Renovate PR #1836 (`@ai-sdk/openai` `^4.0.50` → 4.0.136, `yarn.lock` only) as conflicting with `main` again after later merges.
- **Branch:** `renovate/ai-sdk-openai-4.x-lockfile`, worked on a detached HEAD at its origin tip, pushed with `git push origin HEAD:renovate/ai-sdk-openai-4.x-lockfile` (no force-push).
- **Issue:** none (Renovate PR).

## Steps

1. Duplicate guard: no other queued or running run for 1836. Head is in this repository (`isCrossRepository: false`). Claimed the PR.
2. `git merge origin/main` — one conflict, `yarn.lock`: `main` now has its own `"@ai-sdk/openai@npm:4.0.136"` entry (from another package's pin) plus `^4.0.50` still at 4.0.132, and moved `provider-utils` from 5.0.89 to 5.0.90.
3. Took `main`'s `yarn.lock`, re-applied only the PR's resolution (`^4.0.50` joins the 4.0.136 key, the 4.0.132 entry goes), ran `yarn install`; Yarn removed the orphaned `@ai-sdk/provider-utils@npm:5.0.90`. `git diff origin/main -- yarn.lock`: +1 −27, nothing else.
4. Extended the lesson `text-merged-yarn-lock-fails-immutable-install` with the conflict path.

## Decisions

- Did not resolve the lockfile hunks by hand: either side's hunks would leave stale or duplicate entries. Taking `main`'s file and re-applying the single resolution keeps the PR's intent and lets Yarn prune.
- No Ask First item: no dependency added, only the patch version Renovate proposed.

## Commands and results

- `yarn install --immutable` — passes.
- `yarn guard`, `yarn lessons:check`, `yarn spec-changelogs:check`, `yarn format:check` — see the PR comment of this run.
- No integration test is touched or named by CI; none run locally.

## Open problems / next steps

- The PR's CI runs on the new head; the merge train takes it into a batch once green. Merging stays with the train.
