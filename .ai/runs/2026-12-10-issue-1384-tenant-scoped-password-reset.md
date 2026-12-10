# Run: #1384 password reset reaches only the requested club's account

- **Trigger:** Cezar run `c2d99914-a316-43be-baec-7414c47bf44e` (workflow `vereino-issue`, issue labeled), skill `om-auto-fix-issue`.
- **Issue:** #1384, bug, priority-medium, risk-high. **Branch:** `fix/issue-1384-password-reset-cross-club`.
- **Spec:** `.ai/specs/2026-11-22-vereino-many-clubs-one-instance.md`, *Same e-mail in two clubs* (TEST-M02, reset half).
- **Approvals:** the owner's default comment on #1384 (2026-12-10): Q1, a Vereino override of the reset route now; Q2 (a), one e-mail per club when no club is known.

## Steps

1. Duplicate guard: there is no other queued or running run for 1384. Claimed the issue with an assignee, `in-progress` and a `🤖` comment.
2. Read the platform path. `auth/api/reset.ts` calls `authService.requestPasswordReset(email)`, which calls `findUserByEmail`: no tenant filter and no order. The platform already has `findUserByEmailAndTenant` and `findUsersByEmail` (both used by its sign-in).
3. Built the fix:
   - `foundation/lib/password-reset.ts` (pure, 100 % unit coverage) holds the hint order (host club > form `tenantId` > `om_login_tenant` cookie, UUIDs only), the target selection, the cookie reader and the `/reset` redirect from a club address.
   - `foundation/services/password-reset.ts` repeats the platform steps for each target: the token row, the `?tenant=` link, the event, the platform e-mail (now naming the club) and the in-app notification. One account's failure never stops the others.
   - `src/app/api/auth/reset/route.ts` replaces the plain pass-through. It keeps the platform's two limits, validation, origin check and uniform `{ ok: true }`, plus the #738 per-address limit. Its OpenAPI gains an optional `tenantId`.
   - `src/app/(frontend)/reset/page.tsx`: `/reset` on a club address moves to `APP_URL/reset?tenant=<club tenant>`. On `APP_URL`, `ResetTenantHint` remembers `?tenant=` the way the platform sign-in page does: the `om_login_tenant` cookie and `localStorage`.
   - i18n: `foundation.passwordReset.subject` and `foundation.passwordReset.body` (en, pl).
4. Tests: the new `foundation/ISSUE-1384-password-reset-reaches-its-club.spec.ts`. TEST-M03 now expects `/reset?tenant=…` after the move.
5. Spec *Same e-mail in two clubs* updated, plus a changelog file.

## Decisions

- **A hinted club with no account for the address** sends one e-mail per account, as when no club is known. Sending nothing is the alternative, but then a stale remembered tenant (another club opened once on a shared device) would silently block the reset. Each e-mail names its club, and the answer stays uniform.
- **The tenant reaches the request through the existing `om_login_tenant` cookie**, not through a copy of the platform reset form. The platform sign-in page already writes it, and the Vereino `/reset` page writes it from `?tenant=`.
- **No new system-scope query:** both lookups are the platform `AuthService` methods. Every further read and write runs in the found user's tenant.
- **No upstream issue filed:** posting to an outside repository is outward-facing. A draft is in the PR body for the owner.
- `foundation.resendInvitation` (`services/accounts.ts`) still calls the cross-tenant `requestPasswordReset`. It already refuses a mismatched user with a warning, so it was left out of scope and reported as a follow-up.

## Commands and results

- `yarn typecheck`: passed (after `yarn generate`).
- `npx jest src/modules/foundation/lib/__tests__/password-reset.test.ts --coverage`: 11 passed, 100 % lines, branches and functions.
- `yarn test:integration:vereino --filter ISSUE-1384`: 3 passed (1.7m).
- `yarn test:integration:vereino --filter TEST-M03`: 3 passed (TEST-M03 and the TEST-M02 sign-in case; the filter also matched messaging TEST-M03-secrets).
- `yarn test:integration:vereino --filter ISSUE-1267`: 1 passed (the reset e-mail still sends no platform notification e-mail).
- `yarn guard`: no blocking findings.
- `yarn verify`: first failed at `typecheck:qa` (`TS2322`: a form union with `tenantId?: undefined` is not assignable to the Playwright `form` type; fixed by typing the list as `Record<string, string>[]`), then at `format:check` (two files not formatted; ran `yarn format`). The final full run passed all 27 steps.

## Open problems / next steps

- The owner may override the defaults with `## Owner decision` before merge.
- Upstream: a tenant-aware `requestPasswordReset` in `@open-mercato/core`, after which this override can go.
