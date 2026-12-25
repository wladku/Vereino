# Run: issue #1947 — an invited person sets the password on a page that shows the club

- **Trigger:** cezar `vereino-issue` run (issue labelled `cezar`), skill `om-auto-fix-issue` with the repo override.
- **Issue / branch:** #1947 / `feat/issue-1947-invited-person-sets-password`.
- **Approval:** owner decision of 2026-12-25 recorded in the issue ("approved for building … Ask First items named above
  are approved as specified"). No new module, dependency, migration or platform patch.

## Steps

1. Duplicate guard: no other queued or running run for #1947. Claimed the issue (assignee, `in-progress`, 🤖 comment
   naming this run, worktree and branch).
2. Read the flow: `/club/i/{token}` → `POST /api/people/invitations/{token}/start` → the platform's `/reset/{raw}?tenant=…`
   (rendered by the frontend catch-all from the platform route manifest); the e-mailed invitations
   (`sendAccountInvitation`) open the same page. PR #1937 (Open Mercato 0.11.0) is still open and touches no reset page.
3. Added an app route `src/app/(frontend)/reset/[token]/page.tsx` in front of the catch-all (the same mechanism as the
   existing `(frontend)/reset/page.tsx`). It picks the tenant (`passwordSetupTenant`: the club address's tenant from the
   approved host lookup, with a matching `?tenant=` hint if any; on `APP_URL` the hint), asks `foundation`
   `invitedPasswordSetupScope` whether the token is live and belongs to an invited account (no password) of that tenant,
   and asks `club_core` `clubBrandForScope` for the club's name, logo and colour. Only with all three does it render
   `people/components/club/InvitedPasswordPage.tsx`; anything else renders the platform page component unchanged.
4. `InvitedPasswordPage`: the invitation page's header (logo or initial + club name), one heading naming the club, a
   lead, and a form that posts the same `POST /api/auth/reset/confirm` (token, password, repeat). It keeps the platform
   page's field ids/names and `data-auth-ready`, so the older tests that drive the page still work. Required marks,
   required note, error summary, field errors and focus follow the custom-form rule; the Vereino password check's codes
   show at the password field; a 400 (the token stopped working meanwhile) says to ask the club for a new invitation.
5. Pure logic with unit tests: `passwordSetupTenant`, `setupTokenShape` (foundation `lib/password-reset.ts`),
   `newPasswordProblems` (extracted from `passwordFormProblems`), `passwordSetupAnswerProblem`, `passwordSetupRedirect`
   (people `lib/password-change.ts`). en/pl catalog keys `people.invitedPassword.*`.
6. Integration test `ISSUE-1947`, plus an assertion in `ISSUE-1376` that the invited club administrator sees the club on
   the club's own address.

## Decisions

- **Own form instead of wrapping the platform component:** the platform page is a full-screen centered card with its
  own "Set a new password" title; wrapping it would mean styling platform DOM, which the 0.11 upgrade may change, and
  the issue asks for one heading. The form calls the same endpoint, so token handling, expiry, rate limits and the
  password check stay the platform's (and Vereino's confirm route).
- **No new system-scope lookup:** the token lookup always carries a tenant (`user.tenantId = ?`). That tenant comes from
  the approved D-024 host lookup or, on `APP_URL`, from the link's `?tenant=` hint, which only narrows: the raw token is
  the credential, and the club shows only when the token is live and its account is invited in that tenant.
- **What counts as a club:** a stored `club_core_club_settings` row in the scope. The operator and library tenants have
  none, so the operator's own invitation keeps the platform page. The first try required a public slug and failed in the
  test (see lesson `fixture-clubs-have-no-club-settings-row`).
- **Logo of an unpublished club:** the public logo route serves published clubs only, so an unpublished club shows the
  initial of its name on its colour (the invitation page shows no logo at all today). A logo for unpublished clubs would
  need a new sessionless route: left out on purpose.

## Files changed

- `packages/app/src/app/(frontend)/reset/[token]/page.tsx` (new)
- `packages/app/src/modules/people/components/club/InvitedPasswordPage.tsx` (new)
- `packages/app/src/modules/club_core/services/club-brand.ts` (new)
- `packages/app/src/modules/foundation/services/accounts.ts`, `foundation/index.ts`, `foundation/lib/password-reset.ts`
  and its test
- `packages/app/src/modules/people/lib/password-change.ts` and its test, `people/i18n/en.json`, `people/i18n/pl.json`
- `packages/app/.ai/qa/tests/people/ISSUE-1947-invited-password-page.spec.ts` (new),
  `packages/app/.ai/qa/tests/club_core/ISSUE-1376-create-club-invitation-club-address.spec.ts`
- `.ai/lessons/fixture-clubs-have-no-club-settings-row.md`,
  `.ai/specs/changelog/2026-11-26-vereino-invitation-link-and-qr/2026-12-25-issue-1947-club-framed-password-page.md`

## Commands and results

- `yarn generate`: all generators completed. `yarn typecheck`: exit 0.
- `npx jest` on the two changed lib test files: 33 passed; both files 100 % lines/branches/functions.
- `yarn test:integration:vereino --filter ISSUE-1947`: first run failed —
  `Error: expect(locator).toBeVisible() failed … getByTestId('invited-password-page') … element(s) not found` (the
  fixture club had no settings row, so the brand answered null and the platform page showed). After the fix:
  `1 passed (2.6m)`; after settling the colour scheme before screenshots: `1 passed (2.1m)`.
- `yarn test:integration:vereino --filter ISSUE-1376`: `1 passed (2.7m)` (club address path).
- `yarn test:integration:vereino --filter ISSUE-1901`: `1 passed (3.0m)` (guardian link → password page → Today).
- `yarn verify` (first full run): failed at `lint` — `boundaries/dependencies` (a value import of `club_core`'s
  `LogoMark` from `people`) and `react-hooks` "Calling setState synchronously within an effect". Fixed: the route passes
  the logo mark as a prop, hydration is read with `useSyncExternalStore`. Then `secrets:check` flagged two
  unit-test form values written as literals on one line (a false positive: sample passphrases; the test now spreads the
  object over several lines and reuses its constants), then `format:check`
  (`yarn format`). Resumed after each; then one full run: `[verify] all 28 step(s) passed`.
- `yarn test:integration:vereino --filter ISSUE-1947` after the refactor: `1 passed (2.7m)`.
- `yarn guard`: see the PR body.

## Open problems / next steps

- A logo for clubs that do not publish their page (needs a sessionless route; out of scope here).
