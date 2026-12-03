# Run: issue #1054 — a revoked invitation link also ends the password setup started from it

- **Trigger:** cezar `vereino-issue` task f3582eb8 (`om-auto-fix-issue 1054`), issue labeled `cezar` by the owner.
- **Issue / branch:** #1054 / `fix/issue-1054-revoke-invitation-ends-tokens`. Spec:
  `.ai/specs/2026-11-26-vereino-invitation-link-and-qr.md` (REQ-IL05). Found by the security report of #1032.

## Steps

1. Duplicate guard: no other queued or running run for #1054. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Root cause: `issueInvitationLink` (`people/services/invitation-links.ts`) revoked earlier links only; the 48-hour
   `password_resets` row that `startInvitationLink` → `passwordSetupLink` created from an earlier link stayed valid.
3. Fix: new foundation helper `endPasswordSetupLinks(em, scope, userId, now)` (`foundation/services/accounts.ts`,
   exported from `@/modules/foundation`) marks the user's unused `password_resets` rows used, after checking the user is
   in the club's scope, in the caller's transaction. `issueInvitationLink` counts the earlier unrevoked links that were
   started (`used_count > 0`) and, when any, calls it after revoking them.
4. Integration test `ISSUE-1054-revoked-link-ends-password-setup` (API only): start link A, take link B; A answers
   410, A's setup URL is refused by `/api/auth/reset/confirm` (400), the account stays invited; B's setup sets the
   password.
5. Spec changelog file `2026-12-02-issue-1054-revoke-ends-setup.md`.

## Decisions

- `password_resets` rows carry no origin, and adding one would be a platform-table change (not ours) or a migration
  (Ask First). So every unused setup row of the user ends, but only when a revoked link had been started. This is the
  same behaviour as each setup link already has (`passwordSetupLink` and "Resend invite" end every earlier unused
  row); the guardian keeps a working path through the newer link. A link never started leaves a mailed invitation alone.
- Departure: the link becomes invalid once the person is past the last day (`personActive`), and the daily job closes
  the account (`closeDepartedAccounts` → `auth.users.delete`); the platform's reset confirmation refuses a deleted
  user, so no separate change there.
- New export `endPasswordSetupLinks` is additive (no BC impact).

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1054` — 1 passed (1.4m).
- Same test with the call disabled (oracle) — failed as expected: `Expected: 400, Received: 200`.
- `yarn test:integration:vereino --filter TEST-IL01` — 1 passed (1.4m).
- `yarn verify` — all 25 steps passed.

## Open problems / next steps

- None known.
