---
title: "auth.users.create needs a password or the invitation e-mail; an invited account without e-mail is written like setupInitialTenant"
modules: ["foundation", "people", "club_core", "pilot_register"]
areas: ["architecture", "integration"]
topics: ["accounts", "invitation", "auth-users-create", "seed", "cli", "locale"]
---

# auth.users.create needs a password or the invitation e-mail; an invited account without e-mail is written like setupInitialTenant

**Context**: The pilot club seed spec (#968, Q-PL05) planned the test accounts as `createAccount({ sendInviteEmail: false })` passed through to the platform command `auth.users.create`. The installed command's input schema refines `data.password || data.sendInviteEmail` ("Either password or sendInviteEmail is required"), so the call is refused. A random password followed by clearing `password_hash` would also fire the command's `notifyRoleChanges` (an in-app "role assigned" notification) because it notifies whenever `sendInviteEmail` is false.

**Problem**: Vereino's "invited" account state (`accountState` in `@vereino/core`) is a confirmed user with no password who never signed in; the personal invitation link (#888) only works for such a user. No platform command creates that state without sending the invitation e-mail.

**Rule**: For an account that must stay invited without any e-mail, use `createAccount(input, ctx)` with `sendInviteEmail: false` (foundation `createInvitedUser`): it checks the e-mail hash in the tenant like the command (`email_taken`), writes the `User` (confirmed, `passwordHash: null`) and its `UserRole` rows in one transaction, as `setupInitialTenant` writes a first administrator. Only internal callers (the pilot seed) may pass it; never expose it in a route or command input. Read the installed command's schema before designing around a platform flag.

**CLI locale (#999)**: `auth.users.create` with `sendInviteEmail: true` renders its invitation in the *request's* locale; a CLI command has no request, so the e-mail is always English whatever `--locale` says. A CLI that invites in a chosen language creates the invited user with `createAccount({ sendInviteEmail: false })` and then sends `sendAccountInvitation(container, scope, userId, name, locale, variant)`, which renders through `renderLocalized` (`club_core create-club` and `pilot_register init-operator-scope` do this).

**Applies to**: `packages/app/src/modules/foundation/services/accounts.ts`, `people/services/person-accounts.ts`, `people/services/pilot-seed-contributor.ts`, `pilot_register/services/operator-scope-init.ts`; any future seed or import that creates accounts.
