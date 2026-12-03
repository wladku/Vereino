# Run: default privacy notice states the medical certificate validity date (#1069)

- **Goal and trigger:** cezar run `fc0399dd-7695-4cf0-a922-1ca454ea1815` (workflow `vereino-issue`, `om-auto-fix-issue`) for
  issue #1069, opened by the owner: the default club privacy notice said "Vereino has no field for health data", which is
  wrong since D-038 (#682) stores the consented medical certificate validity date (ropa A15, retention R20).
- **Branch:** `docs/issue-1069-privacy-notice-medical-date`. No spec of its own; the notice belongs to E19-S03 (#469) under
  the engineering standards spec (S9.7), so the change is recorded in
  `.ai/specs/changelog/2026-10-21-engineering-standards-and-patterns/2026-12-02-issue-1069-privacy-notice-medical-date.md`.
- **Route:** `direct` (catalog text fix, no contract, no schema), `backend-ui` light (public page text).

## Steps

1. Duplicate guard: no other queued or running run for 1069. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read `docs/compliance/ropa.md` A15 and `retention.md` R20 for the facts the notice may state.
3. `club_core/i18n/{pl,en}.json`: rewrote `club_core.privacy.data.note1`; added `purposes.item5` (art. 9(2)(a) with
   art. 6(1)(a), withdrawal deletes the date) and `retention.item5` (R20: until withdrawal, leaving or anonymisation,
   at most 12 months after the date passed without renewal; the guardian's consent ends 30 days after the 18th birthday
   unless the person gives their own); moved "last updated" in `changes.lead1` to 2 December 2026.
4. `club_core/lib/privacy-notice.ts`: `purposes` and `retention` show 5 items.
5. Unit test `privacy-notice.test.ts`: the two new keys are shown and the health statements cite art. 9 in both
   languages. Integration test `E19-S03`: the purposes and retention sections show the new items (texts from the catalog).

## Decisions

- The children's short version (`kids.*`) does not mention health, so it stays unchanged (issue item 3).
- Polish wording follows the people module's own term "orzeczenie lekarskie o zdolności do uprawiania sportu".
- Sub-processors (`recipients.item1`) untouched: out of scope (#955).

## Files changed

- `packages/app/src/modules/club_core/i18n/en.json`, `pl.json`
- `packages/app/src/modules/club_core/lib/privacy-notice.ts`
- `packages/app/src/modules/club_core/lib/__tests__/privacy-notice.test.ts`
- `packages/app/.ai/qa/tests/club_core/E19-S03-privacy-notice.spec.ts`
- `.ai/specs/changelog/2026-10-21-engineering-standards-and-patterns/2026-12-02-issue-1069-privacy-notice-medical-date.md`
- this run log

## Commands and results

- `yarn workspace @vereino/app jest src/modules/club_core/lib/__tests__/privacy-notice.test.ts` — 7 passed.
- `yarn spec-changelogs:check` — valid.
- `yarn test:integration:vereino --filter E19-S03` — 1 passed (1.4 m), locally before the PR.
- `yarn verify` — all 25 steps passed (lint: one pre-existing warning in `packages/ui/src/member/error-summary-model.ts`,
  not from this change).
- `yarn guard` — no blocking findings.

## Open problems and next steps

- None in scope. The notice is still a draft until the lawyer confirms the medical basis (Q-O06) and the compliance
  pack; the sub-processor list changes with #955.
