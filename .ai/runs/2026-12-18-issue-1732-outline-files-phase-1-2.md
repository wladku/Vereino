# Run: merge main into PR #1734 (outline files phase 1, #1732)

- **Trigger:** cezar `vereino-pr` run, skill `om-auto-fix-pr`; PR #1734 carried `merge-train-conflict` after later merges into `main`.
- **Issue / PR / branch:** #1732 / #1734 / `feat/issue-1732-training-outline-files-phase-1` (worked on a detached HEAD at its origin tip, pushed with `git push origin HEAD:<branch>`; no force-push, no history rewrite).

## Steps

1. Duplicate guard: no other queued or running run for #1734/#1732.
2. Claimed the PR (assignee, `in-progress`, claim comment).
3. `git merge origin/main`: conflicts only in `packages/app/src/modules/training/i18n/en.json` and `pl.json` (the outline file keys of this branch vs. the exercise library keys of #1723). Resolved as the union of both key sets; both files parse as JSON.
4. Auto-merged without conflict: `training/data/entities.ts`, `data/queries.ts`, `lib/error-codes.ts` (+ test), the isolation inventory and seed, and `migrations/.snapshot-open-mercato.json` (now holds main's `training_library_entries.discipline` column and this branch's outline `files`). Main's `Migration20261218000457_training` sorts before this branch's `Migration20261218070718_training`. The branch's migration is approved on #1694 (Q-OA01…Q-OA04), as recorded in #1732; no new migration was generated.

## Commands and results

- `yarn verify` — all 27 steps passed.
- `yarn test:integration:vereino --filter <id>` — each `1 passed`: TEST-OA02 (2.7m), TEST-OA03 (2.5m), TEST-OA05 (2.5m), TEST-OA06 (2.7m), TEST-OA07 (2.6m), TEST-OA08 (2.5m), ISSUE-628-cross-club-isolation (5.7m).
- `yarn guard` — no blocking findings.

## Open problems / next steps

- None from this run; the merge train takes the PR from here. `needs-qa` stays (manual QA gate).
