# Run: undo a committed people import (#2102)

- **Trigger:** cezar `vereino-issue` run on #2102 (label `cezar`), gap analysis round 4, P49 (PR #2091, still open; read from its branch); owner decision of 2026-12-28; Ask First: one new command and route, no migration — approved on the issue.
- **Branch:** `feat/issue-2102-undo-committed-people-import`.
- **Goal:** "Undo import" on a committed people import while none of the persons it created has an account or any history outside it, through the owning modules' commands (pattern: the fixture-import undo, #1931); otherwise a list of reasons. All or nothing; matched or updated persons never deleted; another club's import refused; counts confirmed first; audited.

## Steps

1. Duplicate guard: no other queued or running run for #2102. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Re-checked the analysis references on `main`: `people/commands/imports.ts` (commit not undoable as a whole), `people/lib/erasure-rules.ts` (`personInUseReasons`), `people_import_rows.result` (ids of what each row created), the `groups.membershipImporter` hook, `groups.memberships.delete` and every departure contributor's `hasHistory`.
3. Pure rules `people/lib/import-undo.ts` (`undoTargets`, `undoReasons`, `importGuardianshipChanged`) with unit tests at 100 %.
4. Reader `people/services/import-undo.ts`: locks the created persons and the import's links, reads roles, departure requests, consent events, other links, other imports (`people_import_rows.result -> personIds`), the `groups` facts through the hook and every other departure contributor.
5. Hook: two optional members on `groups.membershipImporter` — `importUndoFacts` (used memberships of the import, other memberships of the created persons) and `removeImportedMemberships` (nested `groups.memberships.delete`). `groups.memberships.delete` accepts an optional `expectedUpdatedAt` for a nested caller.
6. Command `people.imports.undo` and route `POST /api/people/imports/{id}/undo`; status `undone` (text column, no migration; `cancelled_at` holds the time); the purge takes an undone import 30 days later, every row included.
7. Page: "Undo import" on a committed import, confirmation with the counts of the summary, the refusal's reasons by row with a link to each person, the undone notice. en/pl texts.
8. Isolation probe, BACKWARD_COMPATIBILITY entry, people README, club spec changelog file, lesson `nested-commands-in-one-transaction` extended.
9. Integration test `ISSUE-2102-import-undo` (API and page with axe at 375 px).

## Decisions

- **Persons and links removed by the undo itself, memberships by `groups`:** `people.persons.delete` cannot be reused, because the `groups` departure contributor counts removed memberships as history, so a person whose imported membership was just removed would always look used. People owns persons and links, so its own command soft-deletes them; `groups` rows go through `groups.memberships.delete`.
- **Reasons beyond `people.persons.delete`:** consent events, another import that wrote the person, a changed family link of the import (consents or an end date) and a used membership of the import (also for a matched child) stop the undo too, so nothing someone decided after the import is lost. Invitation links are covered by "account" (an invitation needs a user).
- **No preview route:** the issue approves one route; the confirmation's counts come from the import's summary and the refusal lists the reasons.
- **Not undoable:** the file is imported again; the undo's audit entry holds ids only.
- **Updates of matched persons stay:** the issue asks only that they are never deleted.

## Files

- `packages/app/src/modules/people/{commands/imports.ts,commands/jobs.ts,lib/import-undo.ts,lib/__tests__/import-undo.test.ts,services/import-undo.ts,services/membership-importer.ts,api/imports/[id]/undo/route.ts,api/imports-shared.ts,data/entities.ts,data/validators.ts,lib/error-codes.ts,components/imports/ImportRecord.tsx,components/imports/import-client.ts,i18n/en.json,i18n/pl.json,README.md}`
- `packages/app/src/modules/groups/{services/membership-importer.ts,commands/memberships.ts,data/validators.ts}`
- `packages/app/.ai/qa/tests/people/ISSUE-2102-import-undo.spec.ts`, `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/people.json`
- `BACKWARD_COMPATIBILITY.md`, `.ai/specs/changelog/2026-10-20-vereino-club-management/2026-12-29-issue-2102-import-undo.md`, `.ai/lessons/nested-commands-in-one-transaction.md`, this log.

## Commands and results

- `npx jest src/modules/people/lib/__tests__/import-undo.test.ts --coverage`: 7 passed, `import-undo.ts` 100 % lines, branches, functions (one branch first at 96.96 %: the sort of the matched reasons; fixed with one helper).
- `yarn generate`: done. `yarn typecheck`: passed.
- `yarn test:integration:vereino --filter ISSUE-2102`: 2 passed (4.8 min); again on the final code after the lint fixes: 2 passed (4.5 min); again after the confirmation's wording change: 2 passed (5.9 min).
- `yarn verify` (first run): failed at `lint` with 5 errors in this change (`String()` on a string and a `?? []` in the test, an unneeded assertion and two unused destructured names in `commands/imports.ts`, a variable named `module` in `lib/import-undo.ts`); fixed. Resumed from `lint`: failed at `test` — `people-rules.test.ts` pins the people error-code table and missed the three new codes; added. Resumed from `test`: passed. Final full run: `all 28 step(s) passed`.
- `yarn guard`: no blocking findings.
- `yarn qa-texts:check`: 0 problems.
- Screenshots (375 px) from the page test: the confirmation, the refusal with its reason, the undone import; the first confirmation read "1 family links", so the text now lists the counts after colons in both languages.

## Review round (fresh subagent review of PR #2113)

- **Fixed:** an edited family link of the import (relation, primary payer, start) was removed without a reason; a link or membership of the import edited after its creation (`updated_at` more than 1 s after `created_at`, `editedSinceCreated` in `@vereino/core` `row-edits.ts`, shared by `people` and `groups`, which may not import each other) now stops the undo (`guardianship_changed`, `membership_in_use`), texts updated in both languages.
- **Fixed:** the audit undo of a nested `groups.memberships.delete` could bring back a membership of a person the undo deleted; `restoreMembership` now refuses a removed row whose person is no longer live (422 `groups_reference_invalid`).
- Both covered in `ISSUE-2102-import-undo` (edited link listed; audit restore refused with 422, roster stays empty). The first run failed (`guardianship_changed` missing: the test edited the link less than 1 s after its creation, inside the tolerance); the test now waits 1.5 s before the edit.
- Checks after the fixes: `yarn verify` 28/28 passed; `yarn test:integration:vereino --filter ISSUE-2102` 2 passed (3.7m).
- **Left as is:** a very large import is undone in one long transaction without a progress job (consistent on timeout: everything rolls back); an `undone` import that matched a person still counts as `other_import` for an earlier import, because its updates to that person stay.

## Open problems / next steps

- Undo of very large imports (thousands of rows) may need batched history checks or a job; not seen with real club sizes yet.

- P50 (bank statement import undo) stays on request, as the analysis recommends.

## Base merge (cezar run a54c364f, 2026-12-29)

- Trigger: merge train marked the PR `merge-train-conflict` (DIRTY). Worked on a detached HEAD at `origin/feat/issue-2102-undo-committed-people-import`.
- Merged `origin/main` (c4a4e4b7e) in; one conflict in `BACKWARD_COMPATIBILITY.md` (this PR's #2102 entry and main's #2096 entry at the same place), resolved by keeping both. People i18n catalogs auto-merged (valid JSON).
- `yarn verify`: all 28 steps passed. `yarn guard`: no blocking findings. `yarn test:integration:vereino --filter ISSUE-2102`: 2 passed (3.7m).
- No open review findings on the PR; no code change beyond the merge.

## Base merge (cezar run 6b930166, 2026-12-30)

- Trigger: PR #2113 DIRTY again after later merges. Worked on a detached HEAD at `origin/feat/issue-2102-undo-committed-people-import`.
- Merged `origin/main` (33f66f5aa) in; one conflict in `packages/app/src/modules/people/README.md` (the Routes row: this PR's `POST /api/people/imports/{id}/undo` and main's `POST /api/people/persons/duplicates`, #2098), resolved by keeping both. People i18n catalogs, validators and the isolation inventory auto-merged (valid JSON, no duplicate keys).
- Checks: `yarn typecheck`, `typecheck:qa`, `contracts:check`, `route-isolation:check`, `qa-texts:check`, `format:check` passed; people and groups lib unit tests 665 passed; `yarn guard`: no blocking findings; `yarn test:integration:vereino --filter ISSUE-2102`: 2 passed (3.8m).
- No code change beyond the merge.
