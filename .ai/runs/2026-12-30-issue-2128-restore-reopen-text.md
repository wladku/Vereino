# Run: issue #2128 — the restore and reopen text names the wrong role (P53)

- **Trigger:** cezar run `3df9f64f-aa00-440f-8d16-ddec61603366` (label `cezar` on #2128, owner-filed, 2026-12-30), skill
  `om-auto-fix-issue`.
- **Issue / branch:** #2128 / `fix/issue-2128-restore-reopen-text-names-wrong-role`. Source:
  `.ai/analysis/2026-12-30-gap-analysis-round-5.md`, P53. No spec (UI text bug fix, `direct`).

## Goal

The recovery lines of #2107 (P41) said "The coordinator or the club administrator can restore / reopen it", but only
the club administrator may (`RESTORE_KINDS` and `REOPEN_KINDS = ['club_admin']` in
`activities/commands/occurrences.ts`). A restore is also refused once the session has ended
(`occurrence_already_ended`), yet the cancelled line showed without a time check.

## Steps and decisions

1. Duplicate guard: no other run for #2128. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Re-checked the references on `main`: keys at `activities/i18n/{en,pl}.json:275-276`, shown at
   `ClubSessionPage.tsx` (cancelled, coach only) and `ClubAttendancePage.tsx` (cancelled and done).
3. Reworded both keys in both languages to name the club administrator only. Text only: no permission changed.
4. The cancelled line now shows only while `closesEarly(occurrence.endAt, new Date())` — the existing, unit-tested
   helper of `lib/attendance-sheet.ts` that is true exactly while `now < endAt`, the same bound the restore command
   checks. No new helper, so no new unit test was needed. The closed (reopen) line keeps showing: a reopen has no time
   limit.
5. Tests: the existing assertions read the text through `uiText(<key>)`, so the new wording needs no edit there.
   `ISSUE-139` gains a step: with the browser clock three days on, both pages still show the cancellation but no
   recovery line (`page.clock.setFixedTime`, as in the facilities tests).

## Files changed

- `packages/app/src/modules/activities/i18n/en.json`, `pl.json`
- `packages/app/src/modules/activities/components/club/ClubSessionPage.tsx`, `ClubAttendancePage.tsx`
- `packages/app/.ai/qa/tests/activities/ISSUE-139-coach-cancels-session.spec.ts`

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-139`: 2 passed (ISSUE-139 and the always-run ISSUE-1392), 7.6 min.
- `yarn verify`: first run failed at `glossary:check`:
  `"activities.club.recovery.cancelled" uses the retired term /zaję(?:cia|ć|ciach|ciom|ciami)(?!\p{L})/ ... write "termin"`.
  Reworded the Polish text to "dopóki termin się nie skończy"; `yarn verify --from glossary:check`: all 15 steps passed
  (the steps before it had passed in the first run).
- `yarn guard`: no blocking findings.

## Open problems / next steps

None. Letting the coordinator restore on the phone is a permission change (round 5, question 3), not part of this fix.
