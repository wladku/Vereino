# Run: #1438 — one notification for a teen's own notice, hint on the disabled "back from today"

- **Trigger:** cezar `vereino-issue` run `00ba0b88-cc82-47ae-ad45-2014c4e00f2e` (task "1438"), skill `om-auto-fix-issue`.
- **Issue:** #1438 (follow-up of the owner's manual QA of PR #1431). Owner decision on the issue (2026-12-11): build once #1431 has merged — it had (`e153c5cfb`).
- **Spec:** `.ai/specs/implemented/2026-12-09-vereino-absence-and-injury-notices.md` (DD-AN10, *Events, Jobs, Notifications* row updated; changelog file `2026-12-11-issue-1438-notice-polish.md`).
- **Branch:** `fix/issue-1438-absence-notice-polish`.

## Steps

1. Duplicate guard: the only other run for 1438 (`2b918411…`) was `done` and left no branch or PR; claimed the issue.
2. Notification: `notifyGuardiansOfNotice` (`activities/services/absence-notice-notify.ts`) now skips
   `activities.absence_notice_by_other` for a ward's own notice (`reportedAs = self`) when at least one of the notice's
   attendance rows waits for the guardian (`pending_guardian`) or has a guardian decision already — those rows sent
   `activities.guardian_confirmation_needed` to the same recipients (the ward's active guardians with an account).
3. UI: `AbsenceNoticeFormPage` shows `activities.absenceNotices.form.endNotYet` (en + pl) under the disabled
   "… is back from today" when the notice starts today or later, linked by `aria-describedby`.
4. Integration test `ISSUE-1438-teen-notice-one-notification-and-end-hint` (API + browser at 375 px).

## Decisions

- Read the attendance rows rather than the confirmation notifications: the confirmations come from another subscriber
  (`activities.attendance.declared`) and may not exist yet when this one runs; the rows are written in the notice's
  transaction. A guardian's fast decision sets `guardian_decided_at`, so it still counts as "asked".
- The `immediate` policy (guardians get `activities.ward_declared` per session) keeps `absence_notice_by_other`: the
  issue names only "guardian confirms", and from the rows alone a minor's `immediate` row cannot be told from an adult's.
- A ward's notice that covers no session still sends `absence_notice_by_other` (nothing else tells the guardian).
- The absence of a notification is proven after a control: a coach's notice for the other ward must reach the guardian
  first.

## Commands and results

- `yarn typecheck` — pass.
- `yarn test:integration:vereino --filter ISSUE-1438` — 1 passed (1.6 min).
- Negative check: the same test with the service change reverted fails at the `absence_notice_by_other` assertion (the guardian received it for Kuba's own notice); the change was re-applied.
- `yarn verify` — first run failed at `lint` on `packages/app/.ai/qa/test-results/html/trace/assets/*.js` (the ignored Playwright report left by the failing negative run; `react-hooks/rules-of-hooks` in minified code). Removed the folder; `yarn verify --from lint` — all steps passed (generate and the typechecks passed in the first run).

## Open problems / next steps

- None known.
