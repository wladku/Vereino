# Run: a new login e-mail ends the account's unused password links

- **Trigger:** cezar quick task, fix requested by the owner on 2026-12-25.
- **Issue / PR / branch:** no issue / PR opened by this run / `fix/login-email-change-ends-password-links` (from `origin/main` `7eee7848f`).

## Goal

When the login e-mail of an account changes, every unused password-setup and password-reset link of that user ends in
the same transaction as the change, for invited and for active accounts, whether an administrator changes it on the
person record or the member changes it on the profile. A link sent to the new address afterwards works; other users'
links are untouched.

## Steps

1. Read `updateAccount` (`foundation/services/accounts.ts`) and its two callers: `people.persons.update_account`
   (`people/commands/accounts.ts`) and the own e-mail change `changeOwnEmail` (`foundation/services/own-email.ts`). Both
   reach the platform command `auth.users.update` only through `updateAccount`, so the rule lives there once.
2. Read the platform command: it writes through `resolveCommandEm(ctx)` (`ctx.transactionalEm` when set) inside
   `withAtomicFlush`, which joins an open transaction. `facilities/commands/requests.ts` already runs a platform command
   in a caller's transaction the same way.
3. Changed `updateAccount`: with a new e-mail it opens one transaction (the caller's `transactionalEm`, else a fork of
   `em`), runs `auth.users.update` with `transactionalEm` set to it and, in the same transaction, sets `used_at` on every
   unused `password_resets` row of the user. A block-only update runs as before.
4. Added the integration test `TEST-EC01` (`packages/app/.ai/qa/tests/foundation/`).

## Decisions

- One place (`updateAccount`) instead of each caller: both e-mail change paths go through it, and the invitation sent to
  the new address afterwards (`invitationAfterEmailChange`) creates its own fresh links after the commit, so it still works.
- All unused rows of the user end, as `sendAccountInvitation`, `passwordSetupLink` and `endPasswordSetupLinks` already
  do: the rows carry no origin.
- No migration, no new dependency, no contract change.

## Files changed

- `packages/app/src/modules/foundation/services/accounts.ts`
- `packages/app/.ai/qa/tests/foundation/TEST-EC01-login-email-change-ends-password-links.spec.ts`
- `.ai/runs/2026-12-25-login-email-change-ends-password-links.md`

## Commands and results

- `yarn test:integration:vereino --filter TEST-EC01`: `1 passed (3.0m)`.
- The same test with `accounts.ts` reverted to `main`: fails, so the test covers the rule.
- Neighbouring account tests with the change: `ISSUE-1897` 1 passed, `TEST-737` 1 passed, `TEST-L01` 3 passed, `ISSUE-1054` 1 passed.
- `yarn verify`: first run failed at `lint` (`@typescript-eslint/no-unnecessary-type-assertion` on the new `ctx.transactionalEm` cast); removed the cast; `yarn verify --from typecheck`: all 27 remaining steps passed (`generate` passed in the first run).
- `yarn guard` (compared with `7eee7848f`): no blocking findings.

## Open problems / next steps

- None known.
