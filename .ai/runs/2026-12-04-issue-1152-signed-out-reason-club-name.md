# Run: issue #1152 — say why a session ended after a role change; club name in the member header

- **Trigger:** cezar task `ad36dfd1` (`vereino-issue`, `om-auto-fix-issue 1152`), issue labelled `cezar` by the owner.
- **Issue / branch:** #1152 / `feat/issue-1152-member-session-end-club-name`.
- **Specs touched:** `.ai/specs/implemented/2026-11-26-vereino-staff-second-factor.md` (changelog file only); context from `.ai/specs/2026-12-02-vereino-guardian-account-across-clubs.md` (BR-GA7, TEST-GA04).

## Steps

1. Duplicate guard: no other queued or running run for #1152. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Root cause, finding 1: a role that brings `foundation.second_factor.required` makes `syncAuthRoles` delete the user's
   `sessions` rows (DD-2F10). The next page load goes through the platform's `GET /api/auth/session/refresh`, which
   redirects to `/login?redirect=…` and clears the cookies; no reason is stored anywhere.
3. Root cause, finding 2: nine member club frames build the header brand as `shortName ?? t('<module>.club.title')`
   ("Klub"); `club.name` from `/api/people/me` was never used.
4. Fix 2: `shortName ?? name ?? generic` in all nine frames (and `name?` on their local profile types).
5. Fix 1: a Vereino wrapper `src/app/api/auth/session/refresh/route.ts` (like the `/api/auth/login` wrapper) runs the
   platform handler and, on its redirect to `/login`, reads the browser's last access token (`auth_token`, signature and
   expiry verified). When its session is gone, the person now holds the requirement and the token's roles did not, it
   adds `?signed_out=role_changed`. The `/login` widget `foundation.injection.login-identity` turns it into one sentence
   (`foundation.signedOut.roleChanged`, en + pl). Pure rules in `foundation/lib/signed-out-reason.ts` (100 % unit tests).
6. Integration test `ISSUE-1152-signed-out-reason`.

## Decisions

- **Derive the reason, store nothing.** A stored reason would need a table (a migration, Ask First) or the cache (not
  durable across processes). The browser still sends its signed access token to the refresh route, and its `roles`
  claim tells whether the session was signed in without the requirement.
- **No reason for tokens whose roles already held the requirement** (treasurer, club admin, super-admin): their sessions
  were challenged, so an ended session has another cause (second-factor reset, operator end of sessions).
- **Live role names before RBAC.** The first local run was flaky: right after the role sync the RBAC answer was still the
  old one (cache), so the reason was missing. The service now reads the user's live `UserRole` names first (written in the
  transaction that ended the session) and asks RBAC only as the second source (the cross-club session policy hook).
- **Cross-club case:** `account_links` (#1146) is not on `main`; the reason shows at the other club once its session
  policy hook feeds `holdsSecondFactorRequirement`, as the guardian account spec plans.
- **Fail open to no message:** any error keeps the platform's redirect unchanged; the reason never decides access.

## Files changed

- `packages/app/src/app/api/auth/session/refresh/route.ts` (new wrapper)
- `packages/app/src/modules/foundation/lib/signed-out-reason.ts`, `lib/__tests__/signed-out-reason.test.ts`
- `packages/app/src/modules/foundation/services/signed-out-reason.ts`
- `packages/app/src/modules/foundation/widgets/injection/login-identity/widget.client.tsx`
- `packages/app/src/modules/foundation/i18n/{en,pl}.json`
- nine club frames and four club clients in `activities`, `communication`, `enrolment`, `facilities`, `groups`,
  `open_events`, `payments`, `people`, `training`
- `packages/app/.ai/qa/tests/foundation/ISSUE-1152-signed-out-reason.spec.ts`
- `.ai/specs/changelog/2026-11-26-vereino-staff-second-factor/2026-12-04-issue-1152-signed-out-reason.md`

## Commands and results

- `jest signed-out-reason.test.ts --coverage`: 11 passed, 100 % lines/branches/functions.
- `yarn generate`: ok. `yarn typecheck`: ok.
- `yarn test:integration:vereino --filter ISSUE-1152` (first): 1 flaky — attempt 1 `Expected pattern:
  /\/login\?redirect=%2Fbackend&signed_out=role_changed$/ Received string: "http://127.0.0.1:5184/login?redirect=%2Fbackend"`;
  fixed by the live-role-names decision above.
- `yarn test:integration:vereino --filter ISSUE-1152` (after the fix): 1 passed (1.4 m), no retry.
- `yarn verify`: first run failed at `lint` (2 errors in the new spec: unused `call` import, `String()` on a string);
  fixed, then `yarn verify --from lint`: all 21 remaining steps passed (generate, typecheck, typecheck:packages and
  typecheck:qa had passed in the first run).
- `yarn guard`: no blocking findings.

## Open problems / next steps

- Manual QA (`needs-qa`): coach signed in, made treasurer, reload — `/login` shows the sentence in both locales; a club
  without short name and logo shows its name in the member header.
- Once `account_links` (#1146) lands, check that its session policy hook feeds `holdsSecondFactorRequirement`, so the
  sentence also shows at the club where the role did not change.
