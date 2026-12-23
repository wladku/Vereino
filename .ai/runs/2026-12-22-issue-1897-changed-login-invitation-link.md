# Run: issue #1897 — changed login e-mail of an invited account gets the club invitation link

- **Trigger:** cezar `vereino-issue` workflow, run `acfd1b69-e23f-4aa8-b707-f66773a41905`, skill `om-auto-fix-issue` (repo override).
- **Issue:** #1897 (owner-authored follow-up of #1884 / #1872), labels `bug`, `priority-low`, `risk-low`.
- **Branch:** `fix/issue-1897-update-account-invitation-link`.

## Goal

`people.persons.update_account` on an invited account sends the same e-mail as `people.persons.resend_invitation`
(club name in subject and sender, the person's locale, 7 days, `/club/i/` link, no `/reset/` link) to the new
address; earlier personal links stop working. No new route, migration or dependency.

## Steps

1. Duplicate guard: no earlier queued/running run for #1897. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Root cause: `update_account` called the foundation helper `resendInvitation` (V-L01 fallback: platform
   `requestPasswordReset`, 60-minute reset e-mail); #1872 had moved only `resend_invitation` to `issueInvitationLink` +
   `sendInvitationAgain`.
3. Fix in `people/commands/accounts.ts`: shared helpers `issueAccountInvitationLink` (active person → new 7-day link,
   revokes earlier ones; null when the person has left) and `sendPersonalInvitation` (club e-mail in the person's
   locale); `resend_invitation` uses both (behaviour unchanged); `update_account` uses `invitationAfterEmailChange`
   (request-host check first, then link + e-mail). A refused host stays the `invite_email_failed` warning, as before,
   because the new login is already saved.
4. Removed the now-unused foundation `resendInvitation` (internal surface per `BACKWARD_COMPATIBILITY.md`: all consumers
   change in the same PR) and its `foundation.account.invitation.*` copy (en, pl).
5. Docs: people README account life cycle, foundation README P-07 row, file-header comments; spec changelog entry for
   the people life-cycle spec.
6. Tests: new `ISSUE-1897-changed-login-email-invitation-link`; `TEST-L02` (in `TEST-L01-account-state-and-actions`)
   now expects a personal link and no reset link at the new address.

## Decisions

- Sibling test file instead of extending ISSUE-1872, so `--filter ISSUE-1897` selects exactly this case.
- A person who has left (no longer active) gets no e-mail after a login change: the personal link page would refuse
  the link, so the e-mail would be useless; the change itself still succeeds.

## Files changed

- `packages/app/src/modules/people/commands/accounts.ts`
- `packages/app/src/modules/foundation/services/accounts.ts`, `index.ts`, `i18n/en.json`, `i18n/pl.json`, `README.md`
- `packages/app/src/modules/people/README.md`
- `packages/app/.ai/qa/tests/people/ISSUE-1897-changed-login-email-invitation-link.spec.ts` (new)
- `packages/app/.ai/qa/tests/people/TEST-L01-account-state-and-actions.spec.ts`
- `.ai/specs/changelog/2026-11-14-vereino-people-life-cycle-and-data-entry/2026-12-22-issue-1897-changed-login-personal-link.md`

## Commands and results

- `yarn generate` then `yarn typecheck`: clean.
- `yarn test:integration:vereino --filter ISSUE-1897`: 1 passed.
- `yarn test:integration:vereino --filter TEST-L01`: 3 passed (TEST-L01, TEST-L02, TEST-L20).
- `yarn test:integration:vereino --filter ISSUE-1872`: 1 passed.
- `yarn test:integration:vereino --filter TEST-L02`: "No tests found" (the filter matches file names; TEST-L02 ran in
  the TEST-L01 file above).
- `yarn verify`: all 28 steps passed. `yarn guard`: no blocking findings.

## Open problems / next steps

- None known.
