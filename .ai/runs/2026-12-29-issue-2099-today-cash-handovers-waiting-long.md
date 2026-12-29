# Run: issue #2099 — Today shows the cash handovers waiting more than 3 days

- **Goal / trigger:** Cezar run (`vereino-issue`, label `cezar`) for #2099 — P46 of the gap analysis round 4 (PR #2091):
  the Today row "Handovers to confirm" says how many pending handovers waited more than 3 days, and D-042 records that
  its dashboard point is settled (owner decision of 2026-12-28, recorded in the issue).
- **Branch:** `fix/issue-2099-today-shows-cash-handovers-waiting`. Spec gate: `direct` (UI addition on an existing row,
  no route, job, migration or contract change).

## Steps

1. Duplicate guard: no other run of #2099. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Re-checked P46's references on `main`: the row reads `GET /api/payments/cash-handovers?status=pending` (which
   already returns `sentAt`, oldest sent first); `HANDOVER_REMINDER_DAYS = 3` and `handoverReminderCutoff` exist in
   `payments/lib/cash-handovers.ts`; D-042 line 48 still listed the point as open.
3. Added the pure helper `pendingWaitingLongCount` (same cutoff and strict boundary as `handoversDueReminder`) with
   unit tests, including the exact 3-day boundary, a null and an unreadable `sentAt`.
4. Widget: a second line `club-tile-cash-handovers-waiting-long` ("{count} waiting more than {days} days" / "Czeka
   ponad {days} dni: {count}") only when at least one pending handover waited longer; otherwise the row is unchanged,
   so TEST-089's assertions on `club-tile-cash-handovers-state` keep holding.
5. D-042: the "Old pending handovers" row now says settled (reminder #2053/#2077, Today row #2099).
6. Integration test `payments/ISSUE-2099-today-cash-handovers-waiting-long.spec.ts`: two pending handovers; no line
   when just sent and at three days less an hour; "1 waiting more than 3 days" in en and pl after one is backdated
   to three days and an hour (the test moves `sent_at` in the database, scoped to the club).

## Decisions

- Polish text avoids a plural form of the verb ("Czeka ponad 3 dni: 2") as "Czeka: {count}" already does.
- The count is computed from the first page (100) of the pending queue, which is ordered oldest sent first, so the
  oldest handovers are always counted; a club with more than 100 pending handovers is not a real case.

## Files

- `packages/app/src/modules/payments/lib/cash-handovers.ts`, `lib/__tests__/cash-handovers.test.ts`
- `packages/app/src/modules/payments/widgets/injection/club-today-cash-handovers/widget.client.tsx`
- `packages/app/src/modules/payments/i18n/en.json`, `i18n/pl.json`
- `packages/app/.ai/qa/tests/payments/ISSUE-2099-today-cash-handovers-waiting-long.spec.ts`
- `.ai/specs/research/decisions/D-042-coach-starts-cash-handover-treasurer-confirms.md`

## Commands and results

- `npx jest src/modules/payments/lib/__tests__/cash-handovers.test.ts` — 26 passed.
- `yarn format` reformatted the new spec file (one line wrap); committed separately.
- `yarn test:integration:vereino --filter ISSUE-2099` — 1 passed (7.9 min run, test 56.5 s).
- `yarn verify` — all 28 steps passed.
- `yarn test:integration:vereino --filter TEST-089` (asserts the same Today row) — 1 passed.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- None. No lesson: nothing new was learned beyond existing rules.
