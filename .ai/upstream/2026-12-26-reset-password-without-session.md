---
title: "feat(auth): an invited user who sets the first password should be signed in, not sent back to /login"
status: draft
channel: issue
upstream: ""
found: 2026-12-28
open_mercato_version: 0.11.0
---

## Upstream evidence

Found in the Vereino gap analysis round 3 (`.ai/analysis/2026-12-26-gap-analysis-round-3.md`, P30; issue #2055).
Vereino invites a guardian by creating the account without a password and sending the platform's password-setup link
`/reset/<token>` (`packages/app/src/modules/foundation/services/accounts.ts:628`). After the guardian sets the password
there, the platform sends them to `/login`, where they type the same e-mail and the password they set seconds before.
PR #1918 left it so: "the platform's reset gives no session, and changing that would be an auth change outside this
issue"; #1947 branded the page and kept the platform's token handling and `POST /api/auth/reset/confirm`.

On upstream `main` (commit `0820c5b62e`, checked 2026-12-28), and the same in the installed 0.11.0 `dist`:

- `packages/core/src/modules/auth/api/reset/confirm.ts:36` calls `authService.confirmPasswordReset`, then answers
  `{ ok: true, redirect: withTenantHintPath('/login', user.tenantId) }` (`:65`). It sets no cookie and creates no
  session.
- `packages/core/src/modules/auth/services/authService.ts:270-297` (`confirmPasswordReset`) consumes the token, sets
  the hash and deletes every session of the user (`txEm.nativeDelete(Session, { user: userId })`, `:295`). That part is
  right (PR #888) and must stay.
- `packages/core/src/modules/auth/frontend/reset/[token]/page.tsx:84-92` posts the form and does
  `router.replace(result?.redirect || '/login')`.
- Sessions are only issued by `POST /api/auth/login` (`packages/core/src/modules/auth/api/login.ts:343`
  `auth.createSession`, `:373` `signJwt`, `:462` cookies), which also runs the login interceptors (MFA challenge,
  `:438-453`), the device cookie and the scope-cookie reset. There is no seam for a module to finish the reset with a
  session, short of replacing the confirm route.

Reproduce: create a user without a password, request a reset (or an invitation link) for it, open `/reset/<token>`,
set a password. The answer is `{ ok: true, redirect: "/login?tenant=…" }`, no `Set-Cookie`, and the browser lands on
the sign-in form.

Duplicate search on open-mercato/open-mercato (all states, 2026-12-28): issues and PRs for "reset password session",
"reset password sign in automatically", "password reset login after", "invitation set password session", "auto login
after reset": no match. Title search "reset" (issues, 40 newest) and "reset password" (PRs, 20 newest): related but no
duplicate. #888 (sessions ended on reset), #5901/#6036 (tenant hint in the login redirect), #12265, #12550 (retired
reset links), #14645 (open: an unfinished portal MFA sign-in still ends in a session after a reset), #11923 (open:
replace system e-mails). None asks for a session after setting the password.

## Vereino workaround

None, on purpose: issuing a session from the reset is an auth change (Ask First), and the owner decided on 2026-12-27
(#2055) to write this draft only. The guardian signs in once more after setting the password; the invited-password
page (`packages/app/src/app/(frontend)/reset/[token]/page.tsx`) and the password check in front of the confirm route
(`packages/app/src/app/api/auth/reset/confirm/route.ts`) stay as they are. If upstream adds the option, Vereino turns it
on for invited accounts and drops the extra sign-in step from the first-sign-in flow and its tests.

## Text to file

**Title:** feat(auth): an invited user who sets the first password should be signed in, not sent back to /login

**Description**

An app that invites users by creating an account without a password and sending the `/reset/<token>` link (the
platform's own invitation e-mail does the same, `auth/commands/users.ts:757`) gets a two-step first sign-in: the user sets a password, then
`POST /api/auth/reset/confirm` answers `{ ok: true, redirect: "/login?tenant=…" }` and the user types the same e-mail
and password again. For a first-time user on a phone this is the step where many drop off, and it reads as if the
password did not take.

Today (main `0820c5b62e`):

- `auth/api/reset/confirm.ts:65` returns the `/login` redirect and sets no cookie;
- `authService.confirmPasswordReset` (`auth/services/authService.ts:270-297`) correctly ends every existing session;
- only `auth/api/login.ts` issues a session, with the interceptors (MFA), device cookie and scope-cookie reset, and no
  module can finish the reset with a session without replacing the confirm route.

**Proposal**

1. An opt-in setting (for example `AUTH_RESET_SIGNS_IN=invited|all|off`, default `off`, so nothing changes for
   existing apps), where `invited` covers a token of a user who had no password hash when the token was confirmed.
2. When it applies, `reset/confirm` issues the session through the same code path as `login.ts` (a shared
   "complete sign-in" helper), not a copy: the login after-interceptors run, so an MFA-enrolled user gets the
   `mfa_pending` token and the challenge instead of a full session (compare #14645), the device cookie and the
   scope-cookie reset apply, and `auth.login.success` is emitted. The sessions that existed before are still deleted
   first.
3. The answer's `redirect` becomes the app's post-login target (the same one `login.ts` would pick, tenant hint
   kept); the reset page already follows `result.redirect`, so the page needs no change.
4. Alternatively, a smaller seam: an `afterConfirm` hook or interceptor on `reset/confirm` that receives the user and
   may set cookies and change the redirect, so an app can do 2. itself without replacing the route.

**Why it is safe:** the token already proves control of the mailbox, which is all `/login` would add for a first-time
user who has just chosen the password; MFA stays in front of a full session; the setting is off by default.

**Files:** `packages/core/src/modules/auth/api/reset/confirm.ts`, `packages/core/src/modules/auth/api/login.ts`
(extract the session issuance), `packages/core/src/modules/auth/services/authService.ts` (tell whether the user had a
password).
