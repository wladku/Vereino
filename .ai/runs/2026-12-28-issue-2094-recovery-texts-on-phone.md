# Run: issue #2094 — recovery texts on the phone (P41)

- **Trigger:** cezar run `45fe1aa5-1c01-44b8-b355-f03fb1a529e5`, `om-auto-fix-issue` on the `cezar` label of #2094.
- **Issue:** #2094 (owner, 2026-12-28); source `.ai/analysis/2026-12-29-gap-analysis-round-4.md` section P41 (PR #2091,
  question 4: texts only, no permission change).
- **Branch:** `feat/issue-2094-recovery-texts-on-phone`.
- **Route:** `backend-ui` (member/club pages, i18n) + `testing`; Axis 3 `direct` (texts only, no contract change).

## Steps

1. Duplicate guard: only this run is queued or running for #2094. Claimed the issue (assignee, `in-progress`, `🤖`
   comment naming the run).
2. Re-checked the P41 references on `main`: the `/club` cancelled alerts (`ClubSessionPage.tsx`,
   `ClubAttendancePage.tsx`), the closed list text (`activities.club.attendance.done`), the coach's cash success flash
   (`payments.coach.cash.done`) and the invalid state of `/club/i/[token]` all still match the analysis.
3. Texts, both languages:
   - `activities.club.recovery.cancelled` under the cancelled alert of the attendance page and of the session page
     (only for the reader who runs the session, `coachEntry`; a guardian sees no such line);
   - `activities.club.recovery.closed` in the closed (`done`) alert of the attendance page;
   - `payments.coach.cash.wrongReceipt` appended to the cash success flash with the receipt number, and
     `payments.coach.cash.wrongHelp` under the open "Cash with you" receipts list;
   - `people.invitationLink.page.alreadySet` + `signIn` (link `/login`) and `forgotPassword` (link `/reset`) on every
     invalid invitation state; the same lines for each state, nothing about the person (REQ-IL04).
4. Tests extended: `ISSUE-139` (coach sees the cancelled recovery line on both pages), `ISSUE-1909` (a guardian does
   not), `E03-S04` (closed recovery line), `TEST-045` (flash and receipts help at 375 px), `TEST-IL04` (sign-in and
   forgot-password links on every invalid state, 375 px without overflow).

## Decisions

- No permission, route or contract change (owner decision of 2026-12-28 on question 4): a coach still cannot restore,
  reopen or reverse.
- The session page shows the restore line only to the session's runner: a guardian cannot act on it, and the line would
  only add noise for them.
- The receipts help shows only while the list is open, so "that receipt" points at a visible receipt.
- New keys hold no coach word, so they need no `__instruction`/`__classes` vocabulary variants.

## Files changed

- `packages/app/src/modules/activities/components/club/ClubAttendancePage.tsx`, `ClubSessionPage.tsx`,
  `activities/i18n/{en,pl}.json`
- `packages/app/src/modules/payments/components/club/coach/CoachPaymentsPage.tsx`, `payments/i18n/{en,pl}.json`
- `packages/app/src/modules/people/frontend/club/i/[token]/page.tsx`, `people/i18n/{en,pl}.json`
- `packages/app/.ai/qa/tests/activities/{ISSUE-139-coach-cancels-session,ISSUE-1909-cancelled-session-states,E03-S04-coach-attendance-ui}.spec.ts`,
  `payments/TEST-045-coach-group-payments.spec.ts`, `people/TEST-IL04-invitation-link-invalid.spec.ts`

## Commands and results

- `yarn install --immutable` (fresh worktree), then `yarn verify`: all 28 steps passed.
- `yarn test:integration:vereino --filter <ID>`, one id per run: TEST-IL04 1 passed (7.6m), ISSUE-139 2 passed (5.2m),
  ISSUE-1909 1 passed (6.3m), E03-S04 1 passed (8.0m), TEST-045 1 passed (6.9m).

## Open problems / next steps

- None known. Letting a coach restore their own session or reverse their own cash stays for later (P41, question 4).
