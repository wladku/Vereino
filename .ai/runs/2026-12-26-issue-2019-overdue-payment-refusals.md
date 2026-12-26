# Run — #2019 refusals in a restricted club name the overdue payment

- **Trigger:** cezar `vereino-issue` run (issue labelled `cezar`), skill `om-auto-fix-issue`.
- **Issue:** #2019 (follow-up of #1953 / PR #2014). Owner approval recorded in the issue (2026-12-26).
- **Branch:** `fix/issue-2019-club-restriction-overdue-payment`.

## Steps

1. Duplicate guard: no earlier queued or running run for #2019.
2. The issue depends on PR #2014. It was still open (green, in a merge-train batch), so the branch was started on the
   head of PR #2014 and the PR opens only after #2014 is on `main` (rebased onto `main` first).
3. Claimed the issue (assignee, `in-progress`, `🤖` comment).
4. Implemented:
   - `lib/access-state.ts`: `storedRestrictionCause(value)`, so a missing or unknown stored cause reads as `pilot_ended`.
   - `services/access-state.ts`: `restrictedClubOf` also reads `restriction_cause` (same query) and returns
     `RestrictedClub = ClubScope & { cause }`. This is additive.
   - `lib/access-guards.ts`: `restrictionRefusalMessageKey(code, cause)` and `PAYMENT_OVERDUE_REFUSAL_KEYS`.
   - `services/access-guards.ts`: `restrictionRefusal(code, cause)` builds the table error and swaps in the
     overdue-payment text. Used by the command interceptor (`club_read_only`), the API request guard
     (`club_access_lapsed`) and the `account_links.clubAccess` hook (`club_read_only`).
   - i18n en/pl: `club_core.errors.club_read_only_payment_overdue`, `club_core.errors.club_access_lapsed_payment_overdue`.
   - Unit tests for both causes, a missing cause, an unknown cause and a failed read (still refuses).
   - Integration test `ISSUE-2019`: under `payment_overdue` the administrator's save and the coach's request return the
     new texts with the unchanged codes and 403. Under `pilot_ended` both return the pilot texts.
   - `BACKWARD_COMPATIBILITY.md` row, and a spec changelog file for the club access state spec.

## Decisions

- The cause is read in the same query that finds the restriction, not in a second read. So "the cause cannot be read"
  can only mean the restriction itself was not read, and then the guard fails the same way it does today. It never lets
  a request through. An unknown stored value falls back to the pilot text.
- The error-code table stays as it is (one fixed `messageKey` per code). Only the `error` text of the built error is
  swapped. `foundation`'s shared error factory is untouched.
- The member's text says only that access is paused, as the `/club/lapsed` title does. It does not name the payment.

## Commands and results

- `npx jest` on the three club_core suites: 54 passed.
- `yarn generate && yarn typecheck`: clean.
- `yarn test:integration:vereino --filter ISSUE-2019`: 1 passed (2.0m).
- `yarn verify`: first run failed at `typecheck:qa` (`Property 'error' does not exist on type '{ code?: string | undefined; }'`
  in the new spec; fixed with a typed `errorText` helper), then at `lint` (`Async method 'resolveTranslations' has no
  'await' expression` in the unit test mock; fixed with `Promise.resolve`). Resumed with `--from`: all 23 steps passed.

- PR #2014 merged at 10:17Z. The two commits were rebased onto `main` (`git rebase --onto origin/main <PR #2014 head>`,
  no conflicts). Then: `ISSUE-2019` 1 passed (2.6m), `yarn verify` all 28 steps passed, `yarn guard` no blocking
  findings.

## Open problems / next steps

- None. The PR is open for review.
