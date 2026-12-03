# Run: PR #1073 — merge train batch failed at `typecheck:qa`

- **Goal and trigger**: cezar `vereino-pr` run (om-auto-fix-pr) for PR #1073 (issue #1054): the PR carried
  `merge-train-failed`; `merge-train/verdict` = failure ("broke a batch on its own") on head 3825ca17.
- **Branch**: `fix/issue-1054-revoke-invitation-ends-tokens`, worked on a detached HEAD at its origin tip (3825ca17),
  pushed with `git push origin HEAD:fix/issue-1054-revoke-invitation-ends-tokens`; no force-push.

## Steps

1. Duplicate guard: no other queued or running run for #1073 / #1054.
2. Train batch commit 698340aa (base 3c24e22f + #1073), CI run 47048801131: `gate` failed at `typecheck:qa` —
   `TEST-F07-token-links.spec.ts(2,10)` and `(4,10)`: `error TS2300: Duplicate identifier 'withClient'.` Every other
   job was cancelled after it.
3. Cause: `main` had meanwhile landed the same TEST-F07 probe-table cleanup this PR added on 2026-12-02 (same import,
   same `drop table` in `finally`). Git merged both hunks without a conflict, so the merged file imported `withClient`
   twice and dropped the tables twice.
4. Merged `origin/main` into the branch and took `main`'s copy of the spec file; the PR's lesson extension stays.

## Commands and results

- `yarn typecheck:qa` — exit 0.
- `yarn test:integration:vereino --filter TEST-F07` — 1 passed.
- `yarn test:integration:vereino --filter ISSUE-1054` — 1 passed.
- `yarn format:check`, `qa-texts:check`, `lessons:check`, `spec-changelogs:check` — exit 0.
- `yarn guard` — no blocking findings.

## Files changed

- `packages/app/.ai/qa/tests/foundation/TEST-F07-token-links.spec.ts` — now identical to `main`.
- this log.

## Open problems / next steps

- CI on the pushed head decides; a new commit clears the train's skip. `needs-qa` stays (manual QA).
