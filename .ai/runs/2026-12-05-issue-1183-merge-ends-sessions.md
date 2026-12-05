# Issue #1183: end sessions at once when a merge raises the strictest role

- **Date:** 2026-12-05
- **Agent / tool:** Claude Code (Opus 5.5), om-auto-fix-issue (repo override), cezar run `c7915f4d-474b-487d-9002-da784bc0980f`
- **Trigger:** cezar `vereino-issue` workflow on the `cezar` label of #1183
- **Spec / issue / branch:** `.ai/specs/2026-12-02-vereino-guardian-account-across-clubs.md` (BR-GA7, REQ-GA07), #1183 (follow-up of #1169 / #1142), branch `fix/issue-1183-end-sessions-on-role-raise`
- **Status:** completed

## Goal

A merge of an existing second account (phase 4) could make the strictest role (BR-GA7: second factor, staff session)
stricter for sessions the joining or receiving account already held; they got the rule only at the next sign-in or
switch. End those sessions at once, as a role gain does in `foundation` (`syncAuthRoles` → `endLinkedSessions`), and
leave sessions alone when the merge raises nothing.

## Steps

1. Duplicate guard (`/api/v1/runs`): no other run of #1183. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read the merge command (`account_links/commands/memberships.ts`), the session-policy hook
   (`account_links/services/session-policy.ts`) and the role-gain path (`foundation/services/roles.ts`).
3. Added the pure `raisesRule(own, other)` to `account_links/lib/rules.ts` with unit tests.
4. Exported `strictestRuleOf` and `endSessionsOf` from the session-policy service (the hook now uses them too).
5. The merge command reads each side's rule after the BR-GA3 lock and before the writes, and after the flush ends the
   sessions of every club user of a side whose rule the merge raises, in the merge's transaction.
6. New TEST-GA09 case: a treasurer at A (second factor) merges a guardian at B; B's sessions end, A's stay, B's token
   answers 401 and B's next sign-in asks for the second factor.
7. Spec REQ-GA07, BR-GA7, events table and *Security* updated; changelog file
   `2026-12-05-issue-1183-merge-ends-sessions.md`.

## Decisions

- Both BR-GA7 parts count as a raise (second factor or staff session), not only the second factor as in the role-gain
  path: the issue names both, and a session that started as a non-staff "remember me" session would otherwise keep
  its long lifetime until its next activity report.
- Both sides are checked: normally the joining account gains the receiving account's rule, but the joining account can
  be the stricter one, and then every club of the receiving account ends its sessions.
- The rules are read before the writes (in the transaction, after the account lock) and the sessions are deleted in the
  same transaction, so a rolled-back merge keeps them (as `syncAuthRoles` does).
- No new route, migration or contract change.

## Files changed

- `packages/app/src/modules/account_links/lib/rules.ts`, `lib/__tests__/rules.test.ts`
- `packages/app/src/modules/account_links/services/session-policy.ts`
- `packages/app/src/modules/account_links/commands/memberships.ts`
- `packages/app/.ai/qa/tests/account_links/TEST-GA09-merge-and-unlink.spec.ts`
- `.ai/specs/2026-12-02-vereino-guardian-account-across-clubs.md`, its changelog file

## Commands and results

- `npx jest src/modules/account_links/lib` — 4 suites, 47 tests passed.
- `yarn test:integration:vereino --filter TEST-GA09` — 3 passed (1.8m), including the new case.
- `yarn test:integration:vereino --filter TEST-GA04` (the refactored `endLinkedSessions` path) — 1 passed (1.7m).
- `yarn verify` — all 25 steps passed.
- `yarn guard` — no blocking findings.

## Open problems

None.

## Next steps

Review and merge through the merge train.
