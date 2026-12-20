# Run: people import — decide all waiting rows at once (#1796)

- **Trigger:** cezar `vereino-issue` run `867f3888-31a1-4fc2-984e-c436cbd44888`, skill `om-auto-fix-issue`, issue [#1796](https://github.com/wladku/Vereino/issues/1796) (filed by the owner after the staging pilot).
- **Branch:** `feat/issue-1796-import-bulk-decisions`
- **Spec:** `.ai/specs/2026-10-20-vereino-club-management.md` REQ-036 and its API table (reuse-spec; changelog file `2026-12-20-issue-1796-import-bulk-decisions.md`).

## Goal

A sheet without a PESEL or identifier column puts every row in the review queue; the administrator had to press "Create" 109 times. Add "Create all" / "Skip all" over the waiting rows with a count and a confirmation, one transaction, the same rules and locks as the single-row path; rows with a likely match stay for a manual decision; error rows stay skipped and are listed after the bulk step.

## Decisions

- **Open question of the issue** ("Create all" and same-name candidates): the issue's recommended default — leave them for a manual decision. A "possible match" is a person of the row (participant or guardian) with the same normalised first and last name and birth date as a live club member (`normalizeName` of the sign-up duplicate check, DD-J11). Names are encrypted without a lookup hash, so the read narrows the club's persons by the plain `birth_date` and compares in memory (`lib/import-bulk-decisions.ts`, `services/import-possible-matches.ts`).
- **API:** one new route `POST /api/people/imports/{id}/decisions` (`people.imports.decide_all`, `{ action: create|skip }`) rather than a batch body on the row route: the bulk step needs no row list from the client (the waiting rows span several pages). It locks the import with its lock token (as the commit does), then the waiting rows (`PESSIMISTIC_WRITE`), sets their decision and version as `decide_row` does, and moves the import's version on, so a second bulk call from a stale page answers 409. The issue itself asks for the endpoint (owner-filed), so the additive contract counts as approved.
- **Scope of the bulk action:** every `review` row without a decision (the "Needs decision" queue). The bar shows on the filters that list such rows (All, Needs decision, Review) and hides on New / Matched / Error.
- **Undo:** undoable while the import is open; the snapshot holds row ids only (no personal data in the audit log); the undo clears only rows still holding the bulk decision.
- **Additive read fields:** `pendingPossibleMatches` on one import (null in the list) and `possibleMatch` on a row.

## Files

- `packages/app/src/modules/people/lib/import-bulk-decisions.ts` (+ unit test, 100 % coverage)
- `packages/app/src/modules/people/services/import-possible-matches.ts`
- `packages/app/src/modules/people/commands/imports.ts` (`people.imports.decide_all`)
- `packages/app/src/modules/people/api/imports/[id]/decisions/route.ts`
- `packages/app/src/modules/people/services/import-read.ts`, `api/imports-shared.ts`, `data/validators.ts`
- `packages/app/src/modules/people/components/imports/ImportRecord.tsx`, `import-client.ts`, `i18n/en.json`, `i18n/pl.json`
- `packages/app/.ai/qa/tests/people/ISSUE-1796-import-bulk-decisions.spec.ts`, isolation inventory `people.json`
- spec REQ-036 + API row, spec changelog file

## Commands and results

- `yarn generate` — ok; `yarn typecheck` — ok after one fix (`summary.error` possibly undefined).
- `yarn jest …/import-bulk-decisions.test.ts --coverage` — 6 passed, 100 % lines/branches/functions.
- `yarn test:integration:vereino --filter ISSUE-1796` — 2 passed (first run). A later edit added a ciphertext check with a wrong row count (`Expected length: 16, Received length: 15`; the sheet has 15 data rows); fixed, then 2 passed.
- `yarn test:integration:vereino --filter E02-S04` — 2 passed (same record page, axe light/dark, 375 px); `--filter ISSUE-628` — 1 passed (new isolation probe); `--filter TEST-051` — 2 passed.
- `yarn verify` — the first run failed at `lint` with 162 errors, all in `packages/app/.ai/qa/test-results/html/trace/*.js` (the Playwright HTML report a failed local integration run leaves; gitignored but linted). After deleting that report: `yarn verify --from lint` passed, then one full `yarn verify` passed (28 steps).
- `yarn guard` — no blocking finding.

## Open problems / next steps

- None known. A later improvement could list the possible-match rows first in the queue; today they are marked with a "Possible match" tag and the bulk outcome names their row numbers.

## Follow-up run — merge main (PR #1820, merge-train-conflict)

- Trigger: PR #1820 was DIRTY against `main` after #1795 (PR #1814) changed `ImportRecord.tsx`.
- Merged `origin/main` on a detached HEAD (no rewrite). One conflict in `ImportRecord.tsx`: both sides added a helper after `SummaryTiles` (`BulkOutcomeNotice` here, `applyDecision` from #1795); kept both.
- Decision: "Create all" / "Skip all" now keep `busy` until `refresh()` finishes, the order #1795 set for the single-row decision and the commit — the bulk step moves the version of the import and of every decided row, so releasing the buttons before the re-read would let a click send a spent lock token.
- `yarn typecheck` — ok. `yarn test:integration:vereino --filter ISSUE-1796` — 2 passed; `--filter ISSUE-1795` — 1 passed; `--filter E02-S04` — 2 passed.

## Follow-up run 2 — merge main again (PR #1820, DIRTY)

- Trigger: PR #1820 was DIRTY against `main` again after later merges (#1801 PR #1821 among them).
- Merged `origin/main` on a detached HEAD at `origin/feat/issue-1796-import-bulk-decisions` (no rewrite, no force-push). One conflict, docs only: `.ai/specs/2026-10-20-vereino-club-management.md` REQ-036/REQ-037 — kept this PR's #1796 sentence on REQ-036 and `main`'s #1801 wording (the group page) on REQ-037. The people i18n catalogs (new import template keys from `main`) merged cleanly and parse.
- `yarn generate` — ok; `yarn typecheck` — ok; `yarn test:integration:vereino --filter ISSUE-1796` — 2 passed.
