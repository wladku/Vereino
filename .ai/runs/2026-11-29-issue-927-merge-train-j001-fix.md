# Run: repair the merge-train failure of PR #928 (#927)

- **Trigger:** cezar run of `om-auto-fix-pr 928`; the PR carried `merge-train-failed` (`merge-train/verdict` = failure: "broke a batch on its own").
- **Branch:** `refactor/issue-927-clear-om-0-10-advisories`, worked on a detached HEAD at its origin tip, pushed with `git push origin HEAD:<branch>`.

## Why the train failed

Batch `#928` (run 46230720120, base `44bdc46a`) failed `integration (shard 6/8)` on J-001, in both attempts at a different pick:
`expect(getByRole('option', { name: /Marek Lis/ })).toHaveAttribute('aria-selected', 'true')` → "element(s) not found" (retry: `/Ola Nowak/` in the new-ward form).

Root cause: `@open-mercato/ui` 0.10.1 `LookupSelect` collapses the list into one summary row (`data-testid="lookup-select-selected"`) as soon as the host adopts the picked id, so the option's `aria-selected="true"` lasts one render. The `lookupPerson` helper raced it. The PR's own change (search presenter badge, comments) does not touch either picker (both read `/api/people/persons`); J-001 failed the same way once on #887 (CI failure ledger #410).

## Steps

1. Read the train verdict, the batch run and its shard-6 log.
2. Merged `origin/main` (`44bdc46a`) into the PR head; no conflicts.
3. `lookupPerson` in J-001 and the identical helper in J-002 now assert the summary row: `expect(scope.getByTestId('lookup-select-selected')).toContainText(fullName)`. Not weaker: it proves the host adopted the pick and shows the chosen name.
4. Lesson `lookupselect-pick-is-proven-by-the-summary-row`.

## Files changed

- `packages/app/.ai/qa/tests/journeys/J-001-club-structure-and-family.spec.ts`
- `packages/app/.ai/qa/tests/journeys/J-002-training-declaration-attendance.spec.ts`
- `.ai/lessons/lookupselect-pick-is-proven-by-the-summary-row.md`, this run log

## Commands and results

- `yarn test:integration:vereino --filter J-001`: 1 passed (1.9m).
- `yarn test:integration:vereino --filter J-002`: 1 passed (1.5m).
- `yarn typecheck`: passed. `yarn guard`: no blocking findings. `yarn qa-texts:check`: 0 problems.
- `yarn lessons:check`: valid.

## Open problems / next steps

- Other tests assert `aria-selected` on tabs only; no other `LookupSelect` option assertion found under `packages/app/.ai/qa/tests`.
