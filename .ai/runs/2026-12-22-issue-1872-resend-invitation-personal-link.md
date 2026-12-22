# Run: issue #1872 — the manual re-send of an invitation sends the club's e-mail with a 7-day personal link

- **Trigger:** Cezar run `5250b835-6313-4c87-bc2b-efc6f6185502` (`om-auto-fix-issue`, label `cezar`), 2026-12-22.
- **Issue:** [#1872](https://github.com/wladku/Vereino/issues/1872) (owner; gap analysis round 2 P10; owner decision on #1859).
- **Branch:** `fix/issue-1872-resend-invitation-club-email`.
- **Spec:** `.ai/specs/implemented/2026-11-14-vereino-people-life-cycle-and-data-entry.md` (V-L01, AC-L01); link
  lifetime from `.ai/specs/2026-12-19-vereino-family-invitations-after-import.md` DD-FI10.

## Goal

"Send the invitation again" (`people.persons.resend_invitation`) sent the platform's reset e-mail ("Your invitation,
sent again", no club name or sender, a 60-minute link). It now sends the club's invitation e-mail with a fresh 7-day
personal invitation link, as the owner decided. No migration, no new route, same command id.

## Steps

1. Duplicate guard: only this run for #1872. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read the #1818 (issue #1798) change: `sendAccountInvitation` with the `member` copy, "<club> via Vereino" sender.
   Read the E53 reminder (`people/services/invitation-reminders.ts`), which issues `issueInvitationLink` (7 days).
3. `foundation/services/accounts.ts`: new `sendInvitationAgain` (club sender, person's locale, copy
   `foundation.account.memberInvitationAgain.*` naming `{days}`, `InviteUserEmail` with the caller's link);
   `assertLinkRequestOrigin` exported so the caller checks the host before it makes the link. Both exported from
   `foundation/index.ts` (internal surface, `BACKWARD_COMPATIBILITY.md`).
4. `people/commands/accounts.ts`: the re-send checks the origin (403 `origin_rejected`, #1329), then in one
   transaction the account state (409 `invitation_not_pending`), the person still active (404 `account_not_found`; the
   link page refuses a departed person's link), and issues the link (earlier personal links revoked, REQ-IL05; author
   the administrator); then sends the e-mail post-commit.
5. `people/lib/invitation-links.ts`: `invitationLinkValidDays` (the days the e-mail names, from the TTL) + unit test.
6. Catalogs: foundation en/pl `memberInvitationAgain.*`; `people.account.sentAgain` now says 7 days. Route OpenAPI
   description and the people README updated.
7. Integration: new `ISSUE-1872-resend-invitation-personal-link`; `TEST-L01`, `TEST-F04`, `TEST-F10`, `ISSUE-1329`
   updated from the `/reset/` link to the `/club/i/` link and the new subject.

## Decisions

- The invitation sent again after a changed login e-mail (`people.persons.update_account`) keeps the 60-minute reset
  e-mail: the issue scopes the manual re-send only. Follow-up candidate.
- The origin check stays although the link no longer comes from the request: no weakening of #1329 without the owner.
- Subject differs from the first invitation ("{club} sent your invitation again"), so a test can tell them apart.

## Files changed

See the PR diff: foundation `services/accounts.ts`, `index.ts`, `i18n/*`; people `commands/accounts.ts`,
`lib/invitation-links.ts` (+ test), `i18n/*`, `README.md`, the invitation route's OpenAPI text; five integration specs;
the spec changelog file; this log.

## Commands and results

- `yarn typecheck` — pass.
- `jest src/modules/people/lib/__tests__/invitation-links.test.ts` — 21 passed.
- `yarn test:integration:vereino --filter ISSUE-1872` — 1 passed (2.1m).
- `--filter TEST-L01` — 3 passed (2.4m); `--filter TEST-F04` — 1 passed; `--filter TEST-F10` — 1 passed;
  `--filter ISSUE-1329` — 2 passed.
- `yarn verify` — all 28 steps passed.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- `update_account`'s invitation to a new login address still uses the 60-minute link.
