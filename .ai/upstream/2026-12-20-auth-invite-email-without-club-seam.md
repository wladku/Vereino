---
title: "comment on #11923: the staff invitation of auth.users.create cannot be branded or suppressed without leaving the command"
status: draft
channel: issue
upstream: "https://github.com/open-mercato/open-mercato/issues/11923"
found: 2026-12-20
open_mercato_version: 0.10.1
---

## Upstream evidence

Checked on upstream `main` at `db53bcee8` (2026-12-20).

- `packages/core/src/modules/auth/commands/users.ts`: `auth.users.create` sends `sendInviteToUser` (line 651) when
  `sendInviteEmail` is true. The e-mail has a fixed generic copy (`auth.email.invite.*`: "You have been invited",
  pl "Zaproszenie do systemu"), the instance's default sender, the request's locale and `getSecurityEmailBaseUrl()`
  as the link base. No option names the organization, the sender, the locale or the link base.
- The create schema refuses `sendInviteEmail: false` without a `password`, and with it the command sends the
  "role assigned" notification instead (`notifyRoleChanges`), so an app cannot create an invited user through the
  command and send its own invitation without a second platform e-mail.
- Reproduce: run `auth.users.create` with `{ email, organizationId, roles, sendInviteEmail: true }`; the captured
  e-mail (`OM_TEST_MODE`) has subject "You have been invited" and no organization name.

Duplicate search (2026-12-20, `gh search issues --repo open-mercato/open-mercato --include-prs`): "invite email
customize" (none), "sendInviteEmail" (#11923 open, the general request this belongs to; #2464, #2688, #8187, #12553
unrelated), "invitation email template override" (none). So this is a comment on #11923, not a new issue.

## Vereino workaround

#1798: `packages/app/src/modules/foundation/services/accounts.ts` `createAccount` no longer runs `auth.users.create`.
It writes the invited user the way `setupInitialTenant` does (`createInvitedUser`: row, role links, audit entry), emits
the command's `auth.user.created` event and index entry itself (`AUTH_USER_EVENTS`, `AUTH_USER_INDEXER`, copies of the
platform's `userCrudEvents`/`userCrudIndexer`) and sends the club's invitation (`sendAccountInvitation`, `member` copy).
Test `ISSUE-1798-club-account-invitation`; lesson `invited-account-without-email-needs-direct-user-write`. Once upstream offers a per-key override of the invitation (or an invited
create without any e-mail), go back to `auth.users.create` and drop the copied configs.

## Text to file

A concrete case for this request, from an app with several organizations (sports clubs) on one instance:

`auth.users.create` with `sendInviteEmail: true` sends `sendInviteToUser`'s fixed copy — "You have been invited",
no organization name, the instance's default sender, the link at `getSecurityEmailBaseUrl()`, the language of the
request. Our pilot testers ignored it as spam: nothing in it said which club invited them or why.

We need the invitation to name the organization, come from "<organization> via <app>", link to the organization's own
address and render in the invitee's language. None of that can be passed to the command, and the two ways out both
cost something:

- `sendInviteEmail: false` needs a password (the create schema refuses it otherwise) and then sends the
  "role assigned" notification instead;
- so we write the invited user ourselves (as `setupInitialTenant` does), copy `userCrudEvents`/`userCrudIndexer` to emit
  the same side effects, and send our own invitation, losing the command's undo and its destination checks.

A per-key override (`auth.invite`) as proposed here, or at least an invited create that sends nothing
(`invite: 'none'`, no password, no role notification), would let us go back to the command.
