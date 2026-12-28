# Run: counts-only report of how families activated their accounts (#2050)

- **Trigger:** cezar run `2a91608e-9f04-4efa-b6af-bf6ca1cea2e3` (workflow `vereino-issue`, issue labelled `cezar`), 2026-12-28.
- **Issue:** #2050 (gap analysis round 3, P27). **Branch:** `feat/issue-2050-counts-only-activation-report`.
- **Approval:** the issue body records the owner decision of 2026-12-27: a shell-only, counts-only
  `people invitations status` command, no migration, no route (the Ask First item of an additive operator CLI).

## Steps

1. Duplicate guard: no other queued or running run for #2050. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read `people/data/entities.ts` (`InvitationLink`), the joined counter (`lib/families-joined.ts`,
   `services/families-joined.ts`), the reminder job and `foundation/services/accounts.ts` (password-setup links).
3. Pure split `people/lib/invitation-status.ts` (`activationChannel`, `invitationStatus`, `invitationStatusCounts`)
   with unit tests at 100 % (the "both links" case and the latest-used-link rule included).
4. `foundation.usersWithLiveSetupLink` (ids only, in the club's scope) so "still invited" sees the platform's own
   setup links (the first e-mail, "Resend invite", a started link) and not only the personal links.
5. Service `people/services/invitation-status.ts` (the contacts of DD-FI06, each counted once, nothing decrypted) and
   the CLI `people invitations status --tenant --org` in `people/cli.ts`; usage text states the limits.
6. Runbook section *How the families activated their accounts* in `docs/ops/clubs.md`.
7. Integration test `ISSUE-2050-invitation-status` (six contacts: first e-mail, staff link, reminder link, still
   invited, expired, a guardian of two children counted once; counts only; usage on refused calls).
8. Opened the PR (ready, labelled `review`, `feature`, `skip-qa`, `priority-medium`, `risk-low`).

## Decisions

- **Unit of count: the family contact, not the family.** The channel is a property of an account; a family with two
  guardians can activate through two channels. The contacts are the joined counter's (DD-FI06), so the totals match
  what the panel shows.
- **Channel = the most recently used link** (`last_used_at`; a used link without a time is the oldest): a person who
  opened a staff link after an earlier reminder link was moved by the staff link.
- **Expired** = invited with no live password-setup link and no unrevoked, unexpired personal link: nothing the person
  holds still opens the account.
- No BC entry: an additive operator command, not on the protected list of `BACKWARD_COMPATIBILITY.md` section 7 (as
  the other `people` operator commands).

## Files

- `packages/app/src/modules/people/lib/invitation-status.ts`, `lib/__tests__/invitation-status.test.ts`
- `packages/app/src/modules/people/services/invitation-status.ts`, `people/cli.ts`
- `packages/app/src/modules/foundation/services/accounts.ts`, `foundation/index.ts`
- `packages/app/.ai/qa/tests/people/ISSUE-2050-invitation-status.spec.ts`
- `docs/ops/clubs.md`

## Commands and results

- `npx jest src/modules/people/lib/__tests__/invitation-status.test.ts --coverage`: 11 passed, 100 % lines/branches/functions.
- `yarn typecheck`: exit 0 (after `yarn generate` in the fresh worktree).
- `yarn test:integration:vereino --filter ISSUE-2050`: 1 passed (3.0m), first run.
- `yarn verify`: all 28 steps passed.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- None known. If the operator needs certainty about the channel, a persisted "activated via" column (migration, Ask
  First) is the follow-up the issue names.
