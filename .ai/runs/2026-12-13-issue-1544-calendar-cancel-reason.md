# Run: #1544 — M-03 calendar shows a cancelled session's reason and "Declarations closed"

- **Trigger:** cezar run `77e6688a-f34c-4fd2-a44a-ce5e6bb6de63` (`om-auto-fix-issue 1544`, issue labelled `cezar`).
- **Issue:** https://github.com/wladku/Vereino/issues/1544 (feature, priority-medium, risk-low; no spec needed — UI on
  existing data, mockup D-031).
- **Branch:** `feat/issue-1544-calendar-cancelled-started-session`.

## Steps

1. Duplicate guard: only this run for #1544. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. Read `toCalendarItem` (`activities/components/club/club-client.ts`) and `todayEntryNotice`
   (`activities/lib/club-today.ts`), the helper Today uses for the same two notices.
3. `toCalendarItem` now asks `todayEntryNotice` for a member perspective: a cancelled session with a reason gets the
   note `cancel-reason` ("Cancelled: {reason}", key `activities.club.today.cancelledReason`, the Today wording); a
   planned session whose declarations are closed (started) gets a neutral badge "Declarations closed"
   (`activities.club.today.closed`). Staff perspectives (`coach`, `coordinator`) are unchanged.
4. Integration test `ISSUE-1544` (guardian at 375 px in en and pl; coach calendar unchanged).

## Decisions

- Reused `todayEntryNotice` and the Today catalog keys, so Today and the calendar share one rule and one wording; no
  new i18n keys and no `lib` change, so unit coverage of `lib` is untouched (`club-client.ts` sits outside the coverage
  scope; its behaviour is covered by the integration test, S13.1).
- The cancel reason is shown for member perspectives only: the issue puts the staff perspective out of scope.
- A cancelled session without a reason keeps only the existing "Cancelled" status tag (the cancel route requires a
  reason, so the test covers the reason case only).

## Files changed

- `packages/app/src/modules/activities/components/club/club-client.ts`
- `packages/app/.ai/qa/tests/activities/ISSUE-1544-calendar-cancel-reason-and-closed.spec.ts`
- `.ai/runs/2026-12-13-issue-1544-calendar-cancel-reason.md`

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1544`: first run failed with
  `TypeError: browserContext.addCookies: Invalid URL` (the page was still on `about:blank`); second run failed with
  `Expected: "Cancelled: Boisko zamknięte" / Received: "Odwołany: Boisko zamknięte"` (the locale cookie alone does not
  switch a member page; the club's default locale wins, DD-34). The feature itself rendered in both. After setting the
  club's `defaultLocale` per pass and checking `<html lang>` (as `ISSUE-1533` does): `1 passed (2.1m)`.
- `yarn verify`: `[verify] all 27 step(s) passed`.

## Open problems / next steps

None known.
