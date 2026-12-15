---
title: "bug(auth): password reset picks an arbitrary account when the e-mail exists in several tenants"
status: filed
channel: issue
upstream: "https://github.com/open-mercato/open-mercato/issues/12482"
found: 2026-12-13
open_mercato_version: 0.10.1
---

## Upstream evidence

Checked on upstream `main` at `f49ec5126` (2026-12-13).

- `packages/core/src/modules/auth/api/reset.ts:43` reads only `email` from the form; `:73` calls `authService.requestPasswordReset(requestedEmail)`.
- `packages/core/src/modules/auth/services/authService.ts:217-218`: `requestPasswordReset(email)` calls `findUserByEmail(email)` (`:20-29`), a `findOneWithDecryption` on `User` by e-mail or e-mail hash with no tenant filter and no ordering.
- The sign-in route already handles the same case: `auth/api/login.ts:188-190` uses `findUserByEmailAndTenant` with a tenant and `findUsersByEmail` otherwise, treating an ambiguous match as no user (#2242). `findUserByEmailAndTenant` exists (`authService.ts:42`), but the reset does not use it.
- `auth/frontend/login.tsx:627` links to a bare `/reset`, and `auth/frontend/reset.tsx:28-29` posts the form with `email` only, so the tenant hint the login page holds (`?tenant=`, the session-scoped hint) never reaches the reset.
- Related, not a duplicate: #5901 / #6036 added `?tenant=` to the reset link and the post-reset redirect, based on whichever user the lookup returned.

Repro: create two staff users with the same e-mail in tenants A and B, open `/login?tenant=<A>`, choose "Forgot password", submit the e-mail. Database order decides which account gets the token. When it is B, the mail links to `/reset/<token>?tenant=<B>`, the new password works for B only, and A's password is unchanged. Vereino reproduced this on its staging (#1384).

Duplicate search (2026-12-13, `gh search issues --repo open-mercato/open-mercato --include-prs`): "password reset tenant", "requestPasswordReset", "findUserByEmail reset", "reset password multiple tenants same email", "reset password wrong account", "same email several tenants", "multiple tenants email login reset", "password reset". Only #5901/#6036 (related, above) and unrelated token-hashing items (#2691, #2807). No report of this behaviour.

## Vereino workaround

#1384 (fixed in PR #1394): `packages/app/src/app/api/auth/reset/route.ts` replaces the platform handler. It narrows the reset to the club from the host, the optional form field `tenantId` or the remembered login tenant. With no club known, it sends one e-mail per account, each naming its club (`foundation/services/password-reset.ts`, `foundation/lib/password-reset.ts`, `(frontend)/reset/page.tsx`, `foundation/components/ResetTenantHint.tsx`). Test: `ISSUE-1384-password-reset-reaches-its-club.spec.ts`.

Once upstream resets per tenant, remove the #1384 part of the route override, the reset page and the hint component. Keep the #738 per-address limit wrapper and the club-host link origin, unless upstream covers them as well.

## Text to file

**Title:** bug(auth): password reset picks an arbitrary account when the e-mail exists in several tenants

## Summary

When one e-mail address has a staff account in more than one tenant, "Forgot password" resets whichever account the database returns first. `POST /api/auth/reset` receives only the e-mail, and `AuthService.requestPasswordReset` looks it up with `findUserByEmail`, which has no tenant filter and no ordering. The sign-in route already resolves this case (`findUserByEmailAndTenant` with a tenant, an ambiguous match treated as no user, #2242), but the reset does not.

The mail always goes to the address that was entered, so this is a correctness problem: the user resets a different tenant's password than the one they are signing in to, and the account they wanted keeps the old password.

## Steps to reproduce

1. Create staff users with the same e-mail in tenant A and tenant B.
2. Open `/login?tenant=<A>`, click "Forgot password", submit the e-mail.
3. Open the reset link (`/reset/<token>?tenant=...`, added in #6036) and set a new password.
4. Sign in to tenant A with the new password.

## Expected result

The reset reaches tenant A's account, the one the login page was scoped to. With no tenant known and several matching accounts, the reset does not pick one at random (same rule as sign-in), while the response stays uniform.

## Actual result

The reset token is issued for an arbitrary one of the accounts (B in the run above). Signing in to A with the new password fails.

## Environment

- Version or branch: `main` (`f49ec5126`), also 0.10.1
- Module or area: `core` / `auth` (`api/reset.ts`, `services/authService.ts`, `frontend/reset.tsx`, `frontend/login.tsx`)

## Suggested fix

- Accept an optional `tenantId` on `POST /api/auth/reset` (validator `requestPasswordResetSchema`). The reset page takes it from `?tenant=`, and the login page's "Forgot password" link passes its current tenant hint.
- In `requestPasswordReset(email, tenantId?)`, use `findUserByEmailAndTenant` when a tenant is given. Otherwise use `findUsersByEmail` and issue no token when more than one account matches, as `login.ts` does.
- Test: one e-mail in two tenants, a reset requested for each tenant changes only that tenant's password.
