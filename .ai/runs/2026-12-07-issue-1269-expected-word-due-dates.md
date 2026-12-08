# Run: fix #1269 — one Polish word for "Expected" and formatted due dates on coach and cash-desk screens

- **Trigger:** cezar `vereino-issue` run `addfe339`, issue labelled `cezar` (owner-authored, 2026-12-06).
- **Issue / branch:** #1269; `fix/issue-1269-expected-word-due-dates` from `main` `7a4a7c24`.

## Goal

Make the guardian's Today/session pages use the same word as the coach's attendance list for an expected child, and show every due date on the coach payments page, the cash desk and the panel's charge record through the locale formatter instead of the raw `YYYY-MM-DD`.

## Steps

1. Duplicate guard: no other queued/running run for #1269. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. `activities/i18n/pl.json`: `activities.club.declaration.expected` "Spodziewany" → "Oczekiwany" (the issue's proposal; no owner objection on the issue).
3. Moved the guardian page's local `formatDate` into `payments/lib/charge-ledger.ts` as `formatDueDate(value, locale, short?)` with unit tests; used it in `ClubPaymentsPage`, `CoachPaymentsPage`, `CashAcceptForm` and `ChargeRecord`.
4. `scripts/check-glossary.mjs`: term pair `spodziewan` where English says "expected" (replacement "oczekiwany"), with unit tests.
5. `J-002` journey test: the "Expected"/"Absent" literals now come from the catalogs via `uiText()`.
6. Lesson `member-screen-dates-and-state-words-stay-uniform`.

## Decisions

- Helper in `lib/charge-ledger.ts` (already imported by the guardian page, client-safe, covered by unit tests) rather than `components/client-helpers.ts`.
- Kept the guardian page's exact output (medium date style, "10 gru 2026"), as the issue asks the coach/treasurer screens to match it.
- No integration test asserted the raw due dates, so none needed updating for the date change.

## Commands and results

- `node --test scripts/__tests__/check-glossary.test.mjs`: 15/15 pass; `node scripts/check-glossary.mjs`: 0 problems.
- `npx jest src/modules/payments/lib/__tests__/charge-ledger.test.ts`: 33/33 pass.
- `yarn test:integration:vereino --filter J-002`: 1 passed (2.2 min).
- `yarn verify`: all 26 steps passed.
- `yarn guard`: no blocking findings.

## Open problems / next steps

None.

## Follow-up run 2026-12-08: merge `main` again (PR #1279, `merge-train-conflict`)

- Trigger: PR #1279 was `CONFLICTING` after #1268 (#1283) rewrote the guardian charge card in `ClubPaymentsPage.tsx` (the whole card became the checkbox's label).
- Worked on a detached HEAD at `origin/fix/issue-1269-expected-word-due-dates`, merged `origin/main` (no force-push, no rewritten history).
- Conflict resolution: kept main's label-wrapped card structure as is and applied this PR's one change inside it (`formatDate` → `formatDueDate` for the due date); the campaign card's `formatDueDate` merged cleanly.
- `yarn generate` + `yarn typecheck`: pass. `npx jest src/modules/payments`: 26 suites, 432 tests pass. `node --test scripts/__tests__/check-glossary.test.mjs`: 15/15 pass.
- Integration (local, Testcontainers): `ISSUE-1268` 1 passed (1.6 min), `J-002` 1 passed (1.7 min), `E07-S03` 1 passed (1.8 min).
