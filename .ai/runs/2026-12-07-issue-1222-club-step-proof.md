# Run: a proof from the target club on every cross-club step (#1222)

- **Goal and trigger:** cezar run `e680fa28` (workflow `vereino-issue`), started 2026-12-07 by the owner for #1222
  with the owner's decision of 2026-12-07 (the step-up option): every step from one club into the person's linked
  account of another club needs a fresh proof from that club.
- **Spec:** `.ai/specs/implemented/2026-12-02-vereino-guardian-account-across-clubs.md` (DD-GA06, *Security*, Q-GA09).
- **Issue / branch:** #1222, `fix/issue-1222-club-switch-step-up`.

## Steps

1. Duplicate guard (no other queued or running run of #1222), claim on #1222 (assignee, `in-progress`, claim comment).
2. Read the redeem (`account_links/services/redeem.ts`, `links.ts`), the social sign-in mapping and the foundation
   round trip (`foundation/api/identity/round-trip.ts`), the second-factor gate and the password copy command.
3. Built the change (below), updated the spec, the changelog entry and the account-link integration tests.
4. Ran typecheck, the touched unit tests, the integration tests and `yarn verify` (results below).

## Decisions

- **Reuse the staff second-factor gate.** `withSecondFactor` gets an option `{ stepUp: true }`: the e-mail code is
  asked whatever the user's roles. The Google rule of DD-2F06 still applies only to a user holding the requirement,
  so a guardian with a Google link of their own in the target club is not refused. No new dependency, table or route.
- **Both `link` and `switch` redeems** ask the code: both sign in as the target club's user from another club's
  session; the admin panel's switch is a `switch` redeem.
- **Social sign-in through another club's link** (`viaLinkedClub`) always goes through the gate with `stepUp`, before
  and instead of the provider-as-second-factor check; the hand-off answers a 303 to the code page on the club's
  address with the provisional cookie.
- **Password copy** compares the two users' `email_hash` (existing data, as the link compared them, BR-GA5) instead of
  a new column: a copy needs equal hashes now. No migration.
- **Code page copy:** `?step=club` on `/login/second-factor` shows a sentence that fits every role
  (`foundation.secondFactor.page.clubStepDescription`, en and pl).

## Files changed

- `packages/app/src/modules/foundation/services/second-factor/gate.ts`, `lib/second-factor.ts` (+ unit test),
  `services/identity.ts`, `api/identity/round-trip.ts`, `i18n/en.json`, `i18n/pl.json`
- `packages/app/src/app/login/second-factor/page.tsx`
- `packages/app/src/modules/account_links/services/redeem.ts`, `services/social-sign-in.ts`, `commands/password.ts`,
  `lib/password-sync.ts` (+ unit test), `api/handoffs/redeem/route.ts` (OpenAPI text)
- `packages/app/.ai/qa/tests/_fixtures/account-links.ts`, `account_links/TEST-GA01`, `GA02`, `GA04`, `GA06`, `GA08`,
  `GA12`
- spec, `.ai/specs/changelog/2026-12-02-vereino-guardian-account-across-clubs/2026-12-07-issue-1222-proof-per-club-step.md`

## Commands and results

- `yarn typecheck`, `yarn typecheck:qa`: pass.
- `jest` on `foundation/lib/__tests__/second-factor.test.ts` and `account_links/lib/__tests__/password-sync.test.ts`:
  37 passed.
- Integration and gate results: see *Results* below.

## Results

- `yarn test:integration:vereino --filter <ID>`, one id per run, all passed: TEST-GA06 (1 passed), TEST-GA02,
  TEST-GA04, TEST-GA12, TEST-GA01 (1 passed each), TEST-GA08 (2 passed); unedited account-link tests that call the
  link redeem: TEST-GA03, TEST-GA05, TEST-GA07, TEST-GA10, TEST-GA11 (exit 0 each).
- `yarn verify`: all 27 steps passed. `yarn guard`: no blocking findings.
- First full `yarn typecheck` failed only on missing `.mercato/generated` files of a fresh worktree; after
  `yarn install` and `yarn generate` it passed.

## Open problems / next steps

- None known at the time of writing.
