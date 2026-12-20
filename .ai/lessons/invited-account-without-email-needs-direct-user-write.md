---
title: "auth.users.create needs a password or the invitation e-mail; an invited account without e-mail is written like setupInitialTenant"
modules: ["foundation", "people", "club_core", "pilot_register"]
areas: ["architecture", "integration"]
topics: ["accounts", "invitation", "auth-users-create", "seed", "locale", "email"]
---

# auth.users.create needs a password or the invitation e-mail; an invited account without e-mail is written like setupInitialTenant

**Context**: The pilot club seed spec (#968, Q-PL05) planned the test accounts as `createAccount({ sendInviteEmail: false })` passed through to the platform command `auth.users.create`. The installed command's input schema refines `data.password || data.sendInviteEmail` ("Either password or sendInviteEmail is required"), so the call is refused. A random password followed by clearing `password_hash` would also fire the command's `notifyRoleChanges` (an in-app "role assigned" notification) because it notifies whenever `sendInviteEmail` is false.

**Problem**: Vereino's "invited" account state (`accountState` in `@vereino/core`) is a confirmed user with no password who never signed in; the personal invitation link (#888) only works for such a user. No platform command creates that state without sending the invitation e-mail.

**Rule**: For an account that must stay invited without any e-mail, use `createAccount(input, ctx)` with `sendInviteEmail: false` (foundation `createInvitedUser`): it checks the e-mail hash in the tenant like the command (`email_taken`), writes the `User` (confirmed, `passwordHash: null`) and its `UserRole` rows in one transaction, as `setupInitialTenant` writes a first administrator. Only internal callers (the pilot seed) may pass it; never expose it in a route or command input. Read the installed command's schema before designing around a platform flag.

**CLI locale (#999)**: `auth.users.create` with `sendInviteEmail: true` renders its invitation in the *request's* locale; a CLI command has no request, so the e-mail is always English whatever `--locale` says. A CLI that invites in a chosen language creates the invited user with `createAccount({ sendInviteEmail: false })` and then sends `sendAccountInvitation(container, scope, userId, name, locale, variant)`, which renders through `renderLocalized` (`club_core create-club` and `pilot_register init-operator-scope` do this).

**Every club account since #1798**: the platform's own invitation (`sendInviteToUser`) said only "Zaproszenie do systemu" — no club name, the instance's default sender, the administrator's request locale — and a pilot tester deleted it as spam. `createAccount` therefore never runs `auth.users.create` any more: it always writes the invited user this way (now also emitting the command's `auth.user.created` event and index entry, with the session user as the audit actor) and, unless `sendInviteEmail: false`, sends `sendAccountInvitation` with the `member` copy; the caller passes `invitation: { clubName, locale: localeForPerson(...), linkBase }`. Never call `auth.users.create` with `sendInviteEmail: true` for a club person. A test of an invitation asserts its subject and sender and that exactly one e-mail reached the address (`ISSUE-1798-club-account-invitation`); a `/reset/` link alone does not show whose e-mail it is. Upstream: open-mercato#11923 (`.ai/upstream/2026-12-20-auth-invite-email-without-club-seam.md`); when it lands, go back to the command.

**Applies to**: `packages/app/src/modules/foundation/services/accounts.ts`, `people/services/person-accounts.ts`, `people/services/pilot-seed-contributor.ts`, `pilot_register/services/operator-scope-init.ts`; any future seed or import that creates accounts.
