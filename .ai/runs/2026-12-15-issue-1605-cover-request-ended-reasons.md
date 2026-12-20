# Run: issue #1605 — cover requests: the real reason of an ended request, and a notice to the acceptor on withdrawal

- **Trigger:** cezar run `fdb81516-a230-4e0e-9d34-fbc67be3a529` (workflow `vereino-issue`, `issue.labeled` `cezar`), skill
  `om-auto-fix-issue`.
- **Issue:** #1605 (owner-authored QA follow-up of PR #1591, #1581).
- **Branch:** `fix/issue-1605-activities-request-notices`.
- **Spec:** `.ai/specs/implemented/2026-12-13-vereino-coach-substitutions-and-settlement.md` (changelog file
  `2026-12-15-issue-1605-ended-reasons-and-withdrawn-notice.md`).

## Goal

1. Accepting a withdrawn, expired or superseded (cancelled, moved, re-coached) cover request names the real reason
   (PL and EN), not "someone else was faster".
2. Withdrawing a request a colleague already accepted tells that colleague once (in-app and web push).

## Steps and decisions

1. Duplicate guard: no other queued or running run for #1605. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Root cause 1: `coverAcceptProblem` (`activities/lib/cover-requests.ts`) returned `taken` for every status other than
   `open`, and the accept command mapped `taken` to 409 `cover_request_taken`.
   Fix: the rule now returns `withdrawn`, `expired` or `superseded` for those statuses (a Map lookup, so a prototype key
   such as `toString` cannot leak through), and `COVER_ACCEPT_ERROR_CODES` maps each problem to its 409 code. The new
   additive codes are `cover_request_withdrawn`, `cover_request_expired` and `cover_request_superseded`.
   `cover_request_taken` stays for `accepted`, `confirmed` and `declined`, where a colleague did take the request.
   Under BACKWARD_COMPATIBILITY.md §3 this is additive: no code is renamed or removed and no status changes. Only the
   page in this repository reads these codes.
3. `CoverRequestPage`: an accept refused with any "ended" code shows that reason in the alert (`club-cover-ended`;
   `club-cover-taken` and its text stay for `cover_request_taken`), and the live region announces it.
4. Root cause 2: the spec had no notice for a withdrawal. Added the notification type `activities.cover_withdrawn`,
   `notifyCoverWithdrawn` in `services/cover-notice.ts` (only when the request has an acceptor; grouped by request, so it
   is sent once), and the subscriber `notify-cover-withdrawn` on the existing event `activities.cover_request.withdrawn`.
   The type joins `PUSH_ALLOW_LIST` with the `coverWithdrawn` template (activity, day and time only), like the other
   cover entries.
5. Catalogs en/pl for the three error messages, the notice and the push template. Spec text and changelog file updated.

## Files changed

- `packages/app/src/modules/activities/lib/cover-requests.ts`, `lib/__tests__/cover-requests.test.ts`,
  `lib/error-codes.ts`, `commands/cover-requests.ts`, `api/cover-requests/[id]/accept/route.ts` (OpenAPI text),
  `notifications.ts`, `services/cover-notice.ts`, `subscribers/notify-cover-withdrawn.ts`,
  `components/club/CoverRequestPage.tsx`, `i18n/en.json`, `i18n/pl.json`
- `packages/app/src/modules/web_push/lib/categories.ts`, `lib/__tests__/categories.test.ts`, `i18n/en.json`, `i18n/pl.json`
- `packages/app/.ai/qa/tests/activities/ISSUE-1605-cover-request-ended-reasons.spec.ts` (new)
- spec + changelog file, this run log

## Commands and results

- `yarn generate`: completed.
- `npx jest` on the cover-request rules and the push categories: 2 suites, 24 tests passed.
- `yarn typecheck`: clean.
- `yarn test:integration:vereino --filter ISSUE-1605`: 1 passed (1.9m). It covers the API codes for expired,
  withdrawn, superseded and taken requests. It checks that Bartek gets one `activities.cover_withdrawn` notice and that
  Marek and Piotr get none. On a 375 px phone it checks the withdrawn reason in pl and the superseded reason in en.
- The older tests that assert the cover codes and test ids, each run alone: `TEST-CS01` 1 passed (1.9m), `TEST-CS03`
  1 passed (2.1m), `TEST-CS04` 1 passed (2.2m).
- The first `yarn format:check` failed on two unformatted files (the new spec and `web_push/lib/categories.ts`).
  `yarn format` fixed both.
- `yarn test` (309 suites, 3624 tests) and `yarn test:scripts`: passed, coverage at 100 %.
- `yarn guard`: no blocking findings.
- `yarn verify`: all 27 steps passed.

## Open problems / next steps

- None in scope. No platform finding, so no upstream note. No lesson: the bug was a missing case in one pure rule.
