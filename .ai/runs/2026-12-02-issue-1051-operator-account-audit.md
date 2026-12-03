# Run: issue #1051 — audit entry for the operator account of `init-operator-scope`

- **Trigger:** cezar `vereino-issue` task e35c941b (`om-auto-fix-issue 1051`).
- **Issue / branch:** #1051 (bug, security, A09) / `fix/issue-1051-operator-account-audit`.

## Steps

1. Duplicate guard: no earlier queued or running run for #1051. Claimed the issue (assignee, `in-progress`, comment).
2. Root cause: `createAccount(..., { sendInviteEmail: false })` goes to `createInvitedUser`, a direct ORM write of the
   platform `User` and its `UserRole`s that bypasses `auth.users.create` and with it the command bus's action log.
   Callers: `pilot_register init-operator-scope` (operator account) and the pilot club seed (`club_core seed-pilot`).
3. Fix: `createInvitedUser` writes an action-log entry through `actionLogService.log(..., tem)` in the same transaction
   (`INVITED_ACCOUNT_AUDIT`: command id `foundation.accounts.create_invited`, resource `auth.user` / the new user id,
   snapshot with ids and role names only). The actor is a system actor reference, new optional input `auditActor`
   (default `system:foundation.accounts.create_invited`); `init-operator-scope` passes
   `system:cli:pilot_register init-operator-scope`.
4. Test: the existing TEST-PR04 case for `init-operator-scope` (#999) now also asserts exactly one action-log row for the
   new user, found by the unencrypted columns, in the operator organization, with no user actor, no undo token and no
   command payload.
5. Lesson `direct-platform-write-writes-its-audit-entry`.

## Decisions

- Audit inside `createInvitedUser`, not only in the operator command: the pilot seed's accounts have the same gap and the
  helper is the one place that bypasses the platform command. Same transaction, so no account exists without its entry.
- `auditActor` is an additive optional field of a Vereino-internal helper input (no route, command or CLI input exposes
  it); no contract change.
- The test reads the row by `tenant_id`, `resource_kind`, `resource_id` because `command_id`, `action_label`,
  `context_json` and snapshots are encrypted at rest; the system actor in `context_json` is therefore not asserted.

## Commands and results

- `yarn generate`, `yarn typecheck` — ok.
- `yarn test:integration:vereino --filter TEST-PR04` — 2 passed (1.5m).
- `yarn test:integration:vereino --filter TEST-PL01` (pilot seed, the other caller of `createInvitedUser`) — 1 passed.
- `yarn verify` — all 25 steps passed.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- None known.
