# Run: issue #2139 — payers get a notice when the month's charges are issued

- **Trigger:** Cezar run `29c1480e-d092-4a83-a454-e4becb848a83` (`om-auto-fix-issue`, label `cezar`), 2026-12-30.
- **Issue:** #2139 (P63 of `.ai/analysis/2026-12-30-gap-analysis-round-5.md`, medium part), opened by the owner; the
  Ask First items (money messaging, a new notification type) are approved in the issue (owner decision of 2026-12-30).
- **Branch:** `feat/issue-2139-charges-issued-notice`.
- **Spec:** `.ai/specs/implemented/2026-10-27-vereino-club-payments.md` (events row + changelog file).

## Goal

A payer gets one notice when a month's charges are issued, before anything is overdue: one per payer and issuing run,
no second on a repeated or retried run, the channels and recipients of `payments.charge_overdue`, nothing crossing
families or clubs. Not the "your fee changes" notice. No migration.

## Steps

1. Duplicate guard: no other queued/running run for #2139. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Re-checked the analysis references on `main`: `payments/notifications.ts` has only `payments.charge_overdue` for a
   payer; the overdue reminder (`services/overdue-reminders.ts`) sends `payments.charge_reminder` by e-mail and in the
   app on `reminderChannels`; both generation commands emit one persistent `payments.charge.created` with the
   `generationId` after the commit.
3. Pure rules `lib/charges-issued.ts` (+ unit tests, 100 %): which month is announced, the dispatch key, the batches per
   payer.
4. Service `services/charges-issued-notices.ts` and persistent subscriber `subscribers/charges-issued-notice.ts` on
   `payments.charge.created`; e-mail template `payments.charges_issued` and the in-app notification type of the same
   id; registered in `di.ts` (worker runtime) and `notifications.ts`; en + pl texts.
5. Older tests: TEST-045 found the overdue reminder by `awaitEmails(piotrEmail, 'Adam')`, which the new notice to the
   same payer also matches; `awaitEmails`/`emailsTo` now accept a `RegExp` and TEST-045 looks the reminder up by its
   template subject (`uiText`). Lesson `new-notice-to-a-payer-breaks-mail-lookups-by-name`.
6. Integration test ISSUE-2139; spec events row and changelog file; module README.

## Decisions

- **Subscriber, not a call in the commands:** the event is persistent, so a failed payer is retried (the service throws
  after sending the others), and both the manual and the daily generation are covered by one seam.
- **Key per month and payer** (`payments:charges-issued:{period}:{payer}`), not per run: a re-generation after an undo
  is a repeated issuing of the same month, so it sends no second notice (acceptance criterion "a repeated or retried
  run sends no second notice").
- **Only a month's run (`kind = 'period'`), not undone, of the club's current month or later:** a course issue is not
  "the month's charges"; a back-filled earlier month (a club entering its history) is not news, and its overdue
  charges reach the payer through the overdue reminder.
- **Not gated on the `overdue_reminders` club switch:** the issue asks for the same channels and recipient rules, not
  the reminder's switch; a switch for this notice would be a new setting (a migration). Noted for the owner in the PR.
- **Texts:** the e-mail reuses the reminder's line, action (with its vocabulary variants) and payer-code keys; new keys
  only for the subject, the lead and the in-app title/body.

## Files changed

- `packages/app/src/modules/payments/lib/charges-issued.ts`, `lib/__tests__/charges-issued.test.ts`
- `packages/app/src/modules/payments/services/charges-issued-notices.ts`
- `packages/app/src/modules/payments/subscribers/charges-issued-notice.ts`
- `packages/app/src/modules/payments/emails/templates.ts`, `notifications.ts`, `di.ts`, `i18n/en.json`, `i18n/pl.json`,
  `README.md`
- `packages/app/.ai/qa/tests/payments/ISSUE-2139-charges-issued-notice.spec.ts`
- `packages/app/.ai/qa/tests/payments/TEST-045-coach-group-payments.spec.ts`,
  `packages/app/.ai/qa/tests/_fixtures/communication.ts`
- `.ai/specs/implemented/2026-10-27-vereino-club-payments.md`,
  `.ai/specs/changelog/2026-10-27-vereino-club-payments/2026-12-30-issue-2139-charges-issued-notice.md`
- `.ai/lessons/new-notice-to-a-payer-breaks-mail-lookups-by-name.md`

## Commands and results

- `npx jest src/modules/payments/lib/__tests__/charges-issued.test.ts --coverage` — 8 passed, 100 % lines/branches/functions.
- `yarn generate` — ok (subscriber `payments:charges-issued` registered).
- `yarn typecheck` — ok.
- `yarn lessons:check` — ok. `yarn format` — ok.
- `yarn test:integration:vereino --filter ISSUE-2139` — first run: `SyntaxError: The requested module '../_fixtures/payments' does not provide an export named 'readNotifications'` (moved the import to `_fixtures/activities`); second run: `Expected "created": 4, Received "created": 0` after the undo (the repeated run is listed too, newest first, with nothing created; the test now undoes the run with `created > 0`); third run: 1 passed.
- `yarn test:integration:vereino --no-build --filter TEST-045` — 1 passed.
- `yarn verify` — failed at `lint` (`restrict-template-expressions` on the `string | RegExp` subject in `_fixtures/communication.ts`; fixed with `String(subject)`), then at `i18n:check-hardcoded` (the English words of the service's internal error; reworded to the `[internal] …: ${…}` form); `yarn verify --from i18n:check-hardcoded` — all 19 steps passed (the earlier steps generate … lint passed in the first two runs).
- `yarn guard` — no blocking findings.

## Open problems

- The notice is not tied to the club's `overdue_reminders` switch (see Decisions); a club that wants no automatic payment messages has no switch for it. A setting would need a migration: owner's call.

## Next steps

- Review and merge through the merge train; then the "your fee changes" notice (the other half of P63 M) if the owner wants it.
