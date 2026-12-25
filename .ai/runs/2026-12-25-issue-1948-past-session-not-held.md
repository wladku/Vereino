# Run: issue #1948 — cancelling an ended session says it did not take place (2026-12-25)

- **Goal and trigger:** cezar `vereino-issue` run `d528c12a` (label `cezar` on #1948, `om-auto-fix-issue`). From the phone UX review round 3 (#1903): the unsettled attendance list offered "Cancel session" for a past session with "The session will not take place. Everyone it concerns is notified."
- **Spec / issue / branch:** no spec (bug fix, `direct`); #1948 with the owner's decision and approval recorded in the issue (2026-12-25); branch `fix/issue-1948-cancelling-ended-session-message`.

## Steps

1. Duplicate guard: no other queued or running run for #1948. Claimed the issue (assignee, `in-progress`, `🤖` comment naming this run).
2. Traced the "will not take place" notices of a cancellation: `activities.occurrences.cancel` emits `activities.occurrence.cancelled`; its consumers are `activities:notify-occurrence-cancelled` (in-app notice and, through its category, web push), `communication:session-cancelled` (session thread message and the e-mail), `lifts:session-cancelled`, `duties:session-cancelled` and `enrolment:trial-session-cancelled` (each ends open items and tells the people concerned), and `activities:club-event-session-cancelled` (club event facts, no notice).
3. Server: `cancelledAfterEnd(endAt, at)` in `activities/lib/activities-rules.ts`; the cancel command decides it with the session's end and the cancellation time and puts `afterEnd` in the event payload and its result. The in-app and communication subscribers return early for `afterEnd`; lifts, duties and enrolment pass `quiet: true` to their commands, which still end the open lifts, slots and trial applications but enqueue no notice (enrolment: no applicant e-mail; the deciders' "back in New" notice stays). The cancel route answers `afterEnd` and `notified: 0` for it.
4. UI: the member cancel action (M-04 `CoachSessionBlock`, M-05 `ClubAttendancePage`, the club event page through the shared dialog) and the panel `CancelOccurrenceDialog` read "The session did not take place" with their own hint, title, text and confirmation when the session's end has passed; the toast follows the server's `afterEnd`. `data-testid`s are unchanged (`data-after-end` added).
5. Tests: unit tests on both sides of the end time; integration test `ISSUE-1948`.

## Decisions

- The flag is decided in the command (server time against `endAt`), not taken from the client and not re-read by the subscribers later, so a delayed persistent delivery still sees the cancellation's own moment.
- Additive only: an optional event payload field, an optional command input field and a new response field; no migration, no contract break. Statistics and coach units are untouched: the session still becomes `cancelled`.
- The `enrolment` deciders' notice ("a trial session was cancelled; the application is back in New") stays: it tells staff about the application's state, not that a session "will not take place".

## Files changed

- `packages/app/src/modules/activities/lib/activities-rules.ts`, `lib/__tests__/activities-rules.test.ts`
- `packages/app/src/modules/activities/commands/occurrences.ts`, `api/occurrences/[id]/cancel/route.ts`, `subscribers/notify-occurrence-cancelled.ts`
- `packages/app/src/modules/activities/components/CancelOccurrenceDialog.tsx`, `components/club/{CoachSessionBlock,ClubAttendancePage,ClubEventDetailPage}.tsx`, `components/club/club-client.ts`, `i18n/{en,pl}.json`
- `packages/app/src/modules/communication/subscribers/session-cancelled.ts`
- `packages/app/src/modules/lifts/{subscribers/session-cancelled.ts,commands/maintenance.ts,data/validators.ts}`
- `packages/app/src/modules/duties/{subscribers/session-cancelled.ts,commands/maintenance.ts,data/validators.ts}`
- `packages/app/src/modules/enrolment/{subscribers/trial-session-cancelled.ts,commands/trials.ts,data/validators.ts}`
- `packages/app/.ai/qa/tests/activities/ISSUE-1948-past-session-not-held.spec.ts`

## Commands and results

- `yarn typecheck`: exit 0. `npx jest src/modules/activities/lib/__tests__/activities-rules.test.ts`: 34 passed.
- `yarn guard`: no blocking findings.
- `yarn test:integration:vereino --filter ISSUE-1948`: first run failed — `expect(received).toContain(expected)`, `Received array: []` on the unsettled list: the test session ended an hour ago, but "unsettled" means ended 24 hours ago or more. Moved it to yesterday; then 1 passed (2.6m).
- `yarn test:integration:vereino --filter ISSUE-139` (future-session cancel, same UI): passed.
- `yarn verify`: all 28 steps passed.

## Open problems / next steps

- None known.
