# Run — #1329 "send the invitation again" on a club host answers 500

- **Trigger:** cezar `vereino-issue` run (task `00521ac5-5cfc-481c-a0e0-581d7cbba585`), issue labeled `cezar`, skill `om-auto-fix-issue`.
- **Issue:** #1329 (owner `wladku`), bug, priority-medium, risk-medium.
- **Branch:** `fix/issue-1329-invitation-resend-club-origin`.
- **Spec:** `.ai/specs/2026-11-22-vereino-many-clubs-one-instance.md` (REQ-M03, row "Platform e-mails and origin check").

## Steps

1. Duplicate guard: no other queued or running run for 1329. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Root cause confirmed in `foundation/services/accounts.ts`: `resendInvitation` called `getSecurityEmailBaseUrl(ctx.request)`; the platform's `assertAllowedAppOrigin` knows only exact origins (`APP_URL`, `NEXT_PUBLIC_APP_URL`, `APP_ALLOWED_ORIGINS`) and threw `AppOriginRejectedError` on `<slug>.<club domain>`, mapped to 500. Note: that helper always returned `APP_URL`; the request was only checked, never used for the link.
3. Fix:
   - `foundation/lib/email-link-origin.ts` `originCheckEnv(env, linkBase)`: the platform allow-list plus the one exact origin of the club's address (null without `APP_URL`, as the platform skips the check then). 100 % unit tests.
   - `resendInvitation(..., linkBase?)`: checks the request origin against that list before any link is made (403 `origin_rejected`, a new foundation code, en/pl messages), then builds the link on `linkBase` (else `getSecurityEmailBaseUrl(undefined)`).
   - `people/commands/accounts.ts`: both callers pass the club's base (`clubOfScope(...).baseUrl`, the club address with `VEREINO_CLUB_DOMAIN`, else `APP_URL`). In `update_account` (the invitation follows a new login e-mail, already saved) an `origin_rejected` becomes the existing `invite_email_failed` warning instead of an error after the write.
   - Route OpenAPI of `POST /api/people/persons/{id}/account/invitation` documents 403 `origin_rejected`.
4. Integration test `ISSUE-1329` on a second app process with `VEREINO_CLUB_DOMAIN` (`startClubDomainApp`): club host 200 + link on the club address; `APP_URL` host 200 + link on the club address; another club's address 403; a foreign host 403 `origin_rejected`; no e-mail on a refusal.
5. Spec changelog file and lesson `platform-origin-check-knows-no-club-hosts`.

## Decisions

- Exact club origin, not a wildcard over the club domain: the club is known from the scope, so the check stays as strict as the platform's and refuses another club's address.
- Out of scope (named in the issue as "likely also affected, not checked"): the first invitation (`auth.users.create` with `sendInviteEmail`) and the platform password reset started on a club host still go through the platform's check; they need the upstream resolver or an override (Ask First per the spec row). Mentioned in the PR as follow-up.

## Results

See the PR body for the commands and their output (unit tests, typecheck, `yarn verify`, `yarn test:integration:vereino --filter ISSUE-1329`).
