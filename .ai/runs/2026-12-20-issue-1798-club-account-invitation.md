# Run: #1798 — "Utwórz konto" sends the club's own invitation

- **Trigger:** cezar `vereino-issue` run `ec527be1-99f3-41eb-a2c8-de4228e782bb` (`om-auto-fix-issue 1798`), unattended.
- **Issue:** #1798 (owner, `bug`, `priority-high`, `risk-medium`).
- **Branch:** `fix/issue-1798-vereino-invite-email`.
- **Spec:** `.ai/specs/implemented/2026-10-27-vereino-foundation-primitives.md` (P-07, AC-F04, AC-F11), updated with a
  changelog file.

## Goal

"Create account" on a person (and the account an accepted application creates) sent the platform's invitation from
`auth.users.create` with `sendInviteEmail: true`: subject "Zaproszenie do systemu", no club name, the instance's
default sender, the administrator's request locale. Send Vereino's own invitation instead (club name, who invites and
why, "Ustaw hasło", 48 h, "ignore it", sender "<club> przez Vereino") and never the platform's.

## Steps

1. Duplicate guard: no other queued/running run for 1798. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Confirmed the cause in the installed platform (`@open-mercato/core` 0.10.1, `auth/commands/users.ts`
   `sendInviteToUser`) and on upstream `main` `db53bcee8`: fixed generic copy, no seam for the organization, sender,
   locale or link base; `sendInviteEmail: false` needs a password and then sends the "role assigned" notification.
   The staging e-mail text itself was not captured by the tester; TEST-F10 already asserted the subject
   "Zaproszenie do systemu", which matches the report.
3. `foundation/services/accounts.ts`: `createAccount` always writes the invited user through `createInvitedUser`
   (the path the pilot seed and the operator init already used, #968/#1051), now with the session user as the audit
   actor, then emits the `auth.users.create` side effects (`auth.user.created`, index entry), then — unless
   `sendInviteEmail: false` — sends `sendAccountInvitation` with the new `member` copy. New input `invitation`
   `{ clubName, locale, linkBase }`, required when an e-mail is sent.
4. `people/services/person-accounts.ts`: passes the club's name and address (`clubOfScope`) and the person's locale
   (`localeForPerson`).
5. Catalogs `foundation.account.memberInvitation.*` in en and pl.
6. Tests: new `ISSUE-1798-club-account-invitation` (subject, sender, body, CTA, hint, link, exactly one e-mail, person
   locale against the request locale, both languages); `TEST-F10` now expects the club invitation in the person's
   locale.
7. Upstream: #11923 already asks for replaceable system e-mails; drafted a supporting comment in
   `.ai/upstream/2026-12-20-auth-invite-email-without-club-seam.md` (status `draft`, owner approves).

## Decisions

- **Bypass `auth.users.create`** rather than send a second e-mail: the command has no way to create an invited user
  silently. The write is the platform's own tenant-setup pattern, already used by `createInvitedUser`. Lost: the
  nested platform audit entry's undo (it would delete a user the person still points at; `people.persons.create_account`
  is itself not undoable) and the command's role-destination check (the roles are the person's desired roles computed
  server-side under the `club_admin` grant, never request input). Flagged in the PR.
- **Person's locale** for the first invitation (was the request's, an accepted deviation on #584): the club's own
  e-mail can take a locale, so AC-F11 is now met for the first invitation too.
- The resend (`people.persons.resend_invitation`, a 60-minute reset link) is unchanged: out of the issue's scope.

## Commands and results

- `yarn install --immutable`, `yarn generate`: ok.
- `yarn typecheck`: exit 0.
- After review: `createInvitedUser` maps a concurrent unique-index violation on the e-mail to 409 `email_taken`, as the
  platform command did.
- `yarn test:integration:vereino --filter <ID>`, one per run: `ISSUE-1798` 1 passed (twice, the second on the final
  code), `TEST-F10` 1 passed, `TEST-F04` 1 passed, `TEST-J07` 1 passed (invitation after an accepted application, job
  context), `TEST-PL01` 1 passed (seed, `sendInviteEmail: false`), `TEST-PR04` 2 passed (operator account).
- `yarn verify`: all 28 steps passed. `yarn guard`: no blocking findings.
- Lesson updated: `invited-account-without-email-needs-direct-user-write` (no new record: it already covered the
  direct write).

## Open problems / next steps

- Staging screenshot of the e-mail (issue acceptance) after deploy: the run cannot reach staging's mailbox.
