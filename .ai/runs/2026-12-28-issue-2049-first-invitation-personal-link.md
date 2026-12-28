# Run: the first invitation e-mail carries the 7-day personal link (#2049)

- **Trigger:** cezar `vereino-issue` run (task `51659fd4`), issue #2049 labelled `cezar` (start gate 2026-12-28 09:00 Europe/Warsaw, passed).
- **Issue:** #2049 — gap analysis round 3, P32. Owner decision 2026-12-27 (Ask First approved): the first club invitation carries a fresh 7-day personal link instead of the 48-hour platform link; the E53 non-goal is lifted; the administrator's and the operator's invitations keep 48 hours.
- **Branch:** `feat/issue-2049-first-invitation-email-personal-link`
- **Spec:** `.ai/specs/2026-12-19-vereino-family-invitations-after-import.md` (non-goal lifted, DD-FI11, reminder rule), changelog file `2026-12-28-issue-2049-first-invitation-personal-link.md`.

## Steps

1. Duplicate guard (`/api/v1/runs`): only this run for #2049. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Read the re-send path of #1884/#1906 (`sendInvitationAgain`, `issueAccountInvitationLink`) and the first invitation (`createAccount` → `sendAccountInvitation` variant `member`, `/reset/` link, 48 h).
3. Implemented:
   - `foundation/lib/invitation-copy.ts`: both member copies (`memberInvitationCopy`, `memberInvitationAgainCopy`) live here and take `days`; the first one says "Open the invitation … valid for {days} days" (en, pl).
   - `foundation/services/accounts.ts`: `createAccount` sends no e-mail any more (the `invitation`/`sendInviteEmail` inputs are gone; the only sender was `people`); `sendInvitationAgain` became `sendMemberInvitation` with `kind: 'first' | 'again'`; the `member` variant of `sendAccountInvitation` is gone (club admin and operator keep their 48-hour platform link); `memberInvitationPreview` takes `validDays`.
   - `people/services/person-accounts.ts`: step 3 links the account to the person and issues the 7-day personal link in the same transaction (`issueInvitationLink`; no author in a job context), step 4 sends the club e-mail after the commit; a failed e-mail stays the `invite_email_failed` warning. `sendInviteEmail: false` (pilot seed) issues no link.
   - `people/lib/invitation-reminders.ts` + service: **found while checking FI07** — the reminder skips a guardian holding any live link, so the first link would have pushed the day-N reminder (default 5) to day 7. New pure rule `liveLinkHoldsReminder`: an unstarted link issued within 10 minutes of the account (the first invitation's) does not hold the reminder back; a started link or a later staff link still does. Unit-tested to 100 %.
   - `pilot_register/services/operator-scope-init.ts`: drops the removed `sendInviteEmail: false`.
4. Tests: unit (`invitation-copy`, `invitation-reminders`); new integration `ISSUE-2049`; updated every spec that read the first invitation's `/reset/` link (fixture `acceptInvitation` now starts the personal link via `passwordSetupUrlOf`, waiting out the start route's 10/min IP limit), FI07 (backdates the first links with the accounts; tells reminder mails by subject; asserts the live first link did not hold the reminder back).

## Decisions

- Send from `people` after linking rather than inside `createAccount`: the personal link is `people`' and needs the person; the foundation cannot import `people`.
- No request-origin check on the first invitation (as before): its link uses the club's own address, not the request host.
- Reminder rule by time window (no migration allowed): the first link is issued in the same command seconds after the user row.

## Commands and results

- `yarn typecheck`: pass (after `yarn generate`).
- `npx jest src/modules/people/lib src/modules/foundation/lib --coverage`: 914 passed; both changed libs 100 %.
- `yarn test:integration:vereino --filter ISSUE-2049`: 1 passed.
- Affected specs, one id per run with `--no-build` on the same build: TEST-FI07 (2 passed), ISSUE-1798, TEST-F04, TEST-EC01, TEST-L01 (3), ISSUE-1899, ISSUE-1901, J-001, TEST-047 (2), E02-S03 (7), TEST-M01 (2), ISSUE-1329 (2), ISSUE-1872, ISSUE-1897 — all passed. (The first batch's log folder under `$HOME/tmp` was deleted by another process mid-run; the last six were rerun with logs under `$TMPDIR`.)
- `yarn format` fixed three files; `yarn lint` caught a redundant `String()` in the new fixture code (fixed).
- `yarn test`: 4347 passed. `yarn guard`: no blocking findings. `yarn verify`: exit 0 (full run, including build).

## Open problems / next steps

- None known; the reminder timing change is documented in DD-FI11 for the owner's review.
