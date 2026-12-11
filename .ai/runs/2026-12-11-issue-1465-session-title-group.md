# Run: issue #1465 — session title repeats the group, 24 px calendar tap target

- **Trigger:** cezar `vereino-issue` run `9ef5c7d2-7f76-4c4d-8f46-e0abad656c9f` (issue labelled `cezar`), skill `om-auto-fix-issue`.
- **Issue:** https://github.com/wladku/Vereino/issues/1465 (owner-filed, `bug`, `priority-low`, `risk-low`).
- **Branch:** `fix/issue-1465-session-title-group-calendar-tap`.

## Goal

"Trening: Żaki · Żaki": the session title adds " · {group}" even when the activity name already names the group. The
calendar card's title link (its only tap target) is 24 px high at 375 px.

## Steps

1. Duplicate guard (`/api/v1/runs`): only this run for #1465. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Added `activities/lib/session-title.ts` (`sessionTitle(activityName, groupName)`) with unit tests at 100 %.
3. Used it at the issue's three call sites (`club/club-client.ts` member/coach calendar and Today, `club/ClubAttendancePage.tsx`
   header, `CoordinatorCalendar.tsx`) and at the same pattern in the staff dashboard `SessionsWidget.tsx`.
4. `@vereino/ui` `calendar-list.tsx`: the title link gets `flex min-h-11 items-center` (44 px); its unit test updated.
5. Grepped `packages/app/.ai/qa/tests` for assertions on the old `name · group` title: none (assertions use `toContainText`
   with the activity name, which still holds).
6. `E03-S04` (coach calendar at 375 px) now also asserts the title link reads "Trening dodatkowy · Żaki" and is at
   least 44 px high.

## Decisions

- The group counts as named when it appears as a whole word or phrase (Unicode letter/digit boundaries, `pl` lower-casing,
  NFC), so "U1" is not hidden by "U12 trening" and "Żaki" is not hidden by "Żakiewicz".
- The helper returns `''` for neither part, so each caller keeps its own fallback (`activities.club.session.untitled`);
  the attendance header keeps passing the untitled label as the name, as before.
- `SessionsWidget` was not named by the issue but builds the same string; fixing it keeps the titles consistent.

## Results

- `jest session-title.test.ts`: 6 passed, `session-title.ts` 100 % lines/branches/functions.
- `yarn workspace @vereino/ui test`: 340 passed, 0 failed.
- `yarn verify`: first run failed at `test` — `src/__tests__/ui/calendar-list.test.tsx:57` still asserted the old link
  classes (`font-semibold focus-visible:focus-indicator rounded-sm outline-none`); updated, then
  `yarn verify --from test` passed (`test`, `test:scripts`, `build`); every earlier step passed in the first run.
- `yarn test:integration:vereino --filter E03-S04`: 1 passed (before and after adding the assertion).
- `yarn guard`: no blocking findings.

## Open problems

None. A first `yarn verify` was started alongside the integration run and stopped at once, since both build in the same
worktree (lesson `parallel-integration-runs-need-own-worktree`).
