# Run: the committed import warns that inviting the families closes the undo (#2130)

- **Trigger:** cezar `vereino-issue` run on #2130 (label `cezar`), gap analysis round 5, P56 (`.ai/analysis/2026-12-30-gap-analysis-round-5.md`); owner decision of 2026-12-30. No Ask First item: texts and docs only.
- **Branch:** `feat/issue-2130-import-undo-invite-warning`.
- **Goal:** warn on the committed import, in the `account` refusal reason and in the runbook and administrator guide that inviting the families closes the undo; the undo rule itself unchanged.

## Steps

1. Duplicate guard: no other queued or running run for #2130. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Re-checked the references on `main`: the rule `people/lib/import-undo.ts` (`hasAccount` → `account`), `people/services/import-undo.ts` (`hasAccount: Boolean(person.userId)`, so an invited account counts), `ImportRecord.tsx` (committed line, refusal list), `docs/ops/clubs.md` step 5 ("each can be undone on its own record", stale since #2102), `docs/help/{en,pl}/administrator-first-evening.md` (no word on the undo).
3. New key `people.imports.record.inviteClosesUndo` (en/pl), shown after "Committed by …" while the import is not purged (testid `people-import-invite-closes-undo`).
4. `people.imports.undo.reason.account` (en/pl) now says it holds also for an account only invited and names the next step.
5. Runbook step 5 and the administrator guide (section 7 step 5 and "Fixing a mistake", en/pl) say the same.
6. Integration test `ISSUE-2130-import-undo-invited-family`: the committed import shows the warning; after the guardian is invited (account created, not signed in) the undo is refused with the `account` reason and its link; axe in light and dark at 375 px.

## Decisions

- **Next step = correct by hand, or "Leaving the club":** the admin UI has no "Close account" button (only `DELETE /api/people/persons/{id}/account`, refused while a guardianship is active) and "Delete person" refuses a person with an account, so the Leaving tab (which ends groups, roles and family links and closes the account the day after the last day) is the only path a club administrator has. Allowing the undo with invitations not accepted yet is a rule change and stays out (analysis P56).
- **Warning shown to every reader of a committed import, not only `people.accounts.manage`:** the person who commits may not be the one who invites; the sentence tells both.
- **Runbook in English only:** `docs/ops` is operator-facing and has no Polish copy; the guides get both languages.

## Files

- `packages/app/src/modules/people/{components/imports/ImportRecord.tsx,i18n/en.json,i18n/pl.json}`
- `packages/app/.ai/qa/tests/people/ISSUE-2130-import-undo-invited-family.spec.ts`
- `docs/ops/clubs.md`, `docs/help/en/administrator-first-evening.md`, `docs/help/pl/administrator-first-evening.md`
- `.ai/specs/changelog/2026-10-20-vereino-club-management/2026-12-30-issue-2130-import-undo-invite-warning.md`

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-2130` → `1 passed (6.0m)` (the test itself 39.7 s).
- `yarn verify` → `[verify] all 28 step(s) passed`.
- `yarn guard` → "No blocking findings."

## Open problems / next steps

- P58 (help guides catch up) should quote these final texts.
- No new lesson: nothing failed beyond a local scripting slip while editing this log.
