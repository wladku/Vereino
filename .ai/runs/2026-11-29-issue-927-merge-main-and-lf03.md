# Run: merge main into PR #928 again and repair integration shard 6/8 (#927)

- **Trigger:** cezar run of `om-auto-fix-pr 928`; the PR was `DIRTY` (`merge-train-conflict`) and `integration (shard 6/8)` failed (run 46236795021).
- **Branch:** `refactor/issue-927-clear-om-0-10-advisories`, worked on a detached HEAD at its origin tip, pushed with `git push origin HEAD:<branch>`.

## Findings

- `main` had meanwhile landed #929, a second PR for the same issue #927 (closed by it): the presenter `badge` drop, the CLI comments, the two lessons and, beyond this PR, `amountExact` in the payments checkout.
- Shard 6/8 failed on `TEST-LF03` (lifts, #926), not on a file this PR touches: `openRequests[].passengers` came back `['Ida K.', 'Ola K.']` instead of `['Ola K.', 'Ida K.']`, in both attempts.
  Root cause: the passengers of one request are inserted in one flush and share `createdAt`, so `orderBy: { createdAt, id }` falls back to random UUID order; the shown order changed between reads.

## Steps and decisions

1. Merged `origin/main` (`63aeb0da`). Five conflicts (`club_core/cli.ts`, `foundation/cli.ts`, `payments/services/checkout.ts`, `people/cli.ts`, `people/search.ts`), all comment-only on this PR's side: took `main`'s version, because #929 is merged and this PR's checkout comment ("`amountExact` is not passed") contradicted `main`'s code. The two lesson "Update" paragraphs this PR added duplicated what #929 already wrote into the lessons, so `main`'s lesson text stays.
2. What the PR still adds over `main`: the J-001/J-002 `LookupSelect` summary-row assertion (merge-train flake fix) with its lesson, and the corrected `eslint.vereino.mjs` rule comment and message.
3. `lifts/services/views.ts`: a request's passenger names are now sorted by name (`names.passengers`), so the order is deterministic; `TEST-LF03` expects the sorted order. No migration (an explicit position column would need one).

## Files changed (this run)

- `packages/app/src/modules/lifts/services/views.ts`
- `packages/app/.ai/qa/tests/lifts/TEST-LF03-offers.spec.ts`
- this run log; merge of `main`

## Commands and results

- `yarn typecheck`: 0 errors.
- `yarn test:integration:vereino --filter TEST-LF03`: 1 passed (1.2m).
- `yarn test:integration:vereino --filter J-001`: 1 passed (1.7m); `--filter J-002`: 1 passed (1.5m), on the merged tree.
- `yarn guard`: no blocking findings. `yarn lint`, `format:check`, `typecheck:qa`, `qa-texts:check`, `i18n:check-hardcoded --strict`, `lessons:check`, `test:scripts` (100 %), lifts jest suites: passed.

## Open problems / next steps

- None beyond the merge train.
