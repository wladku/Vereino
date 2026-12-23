---
title: "An account of a tenant that holds no club needs no core change: ensure the module's role first, invite with createAccount, own the landing"
modules: ["foundation", "people", "pilot_register"]
areas: ["architecture", "testing"]
topics: ["tenant-without-club", "invitation", "second-factor", "custom-role", "login-landing"]
---

# An account of a tenant that holds no club needs no core change: ensure the module's role first, invite with createAccount, own the landing

**Context**: #1894 (municipality view PC-6, epic #1840) asked whether a user of a tenant that holds no club and has no `people` person, with an auth role declared by a module, can be invited, sign in with the staff second factor and open the backend shell. `ISSUE-1894-no-club-tenant-account` showed that the whole path already works. The only change was the test.

**Problem**: Three details are easy to get wrong when a module sets up such a tenant (the shape of `pilot_register init-operator-scope`):
1. The platform's `ensureCustomRoleAcls(em, tenantId, modules)` seeds `setup.defaultRoleFeatures` only into roles that already exist in the tenant. It never creates a role. Without `ensureRoles(em, { roleNames, tenantId })` first, the role silently gets no ACL. `createAccount` then fails with `unknown role`.
2. The sign-in of an account linked to no person lands on `/backend?notice=person-not-linked` (`people.member-landing`). That banner says the account is not linked to a person of the club, which is wrong for a tenant that holds no club. A settings row cannot tell `people` that a tenant holds no club: test clubs made by `createClub` have no `club_core_club_settings` row, but they still expect the notice.
3. The backend shell reads `GET /api/people/me` (`src/components/use-staff-person.ts`). An account without `people.self` gets 403 by design. The read sends `OWN_FORBIDDEN_HEADERS`, so the 403 raises no toast. A browser test that lists unexpected refusals must allow it.

**Rule**: A module whose tenant holds no club:
- calls `ensureRoles`, then `ensureCustomRoleAcls(..., getCliModules())`;
- puts `foundation.second_factor.required` in the role's features when its users must use the second factor;
- writes each user with `createAccount({ roles, sendInviteEmail: false, auditActor }, jobCommandContext(container, scope))`;
- sends `sendAccountInvitation` (or `passwordSetupLink` with its own e-mail) in an explicit locale;
- sets its own sign-in landing with an `auth/login` interceptor whose priority is above `people.member-landing` (see `pilot_register.operator-landing`). That interceptor replaces the platform default `/backend`, so the notice never appears.

**Applies to**: Optional or Enterprise modules that create their own tenant (operator, library, municipality and partner accounts); `packages/app/.ai/qa/tests/_fixtures/no-club-account-probe/probe.mjs`; `foundation/services/accounts.ts`; `people/services/member-landing.ts`; `src/components/use-staff-person.ts`.
