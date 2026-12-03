---
title: "A direct ORM write of a platform record writes the audit entry the platform command would have written"
modules: ["foundation", "pilot_register", "platform"]
areas: ["module-data", "debugging"]
topics: ["audit-logs", "action-log", "cli", "privileged-accounts"]
---

# A direct ORM write of a platform record writes the audit entry the platform command would have written

**Context**: `createInvitedUser` (`foundation/services/accounts.ts`) writes a platform user with the ORM, because the
command `auth.users.create` needs a password or the invitation e-mail. `pilot_register init-operator-scope` creates the
privileged operator account through it, and the security report for merges since 2026-11-27 found that this left no
action-log entry: creating an account on production left no trace (#1051).

**Problem**: The platform's audit trail is written by the command bus. Any write that goes around a platform command (a
seed, a shell command, a setup helper) silently drops it, and no test or typecheck notices.

**Rule**: When Vereino writes a platform record directly instead of through its command, it writes the entry itself in
the same transaction: `container.resolve('actionLogService').log({ tenantId, organizationId, actorUserId, commandId,
resourceKind, resourceId, executionState: 'done', snapshotAfter }, tem)`. A shell command or job has no user: pass a
system actor reference `system:<who>` (for example `system:cli:pilot_register init-operator-scope`) as `actorUserId`;
the service stores it in `context_json.systemActor` and leaves `actor_user_id` null. Put ids and role names in the
snapshot, never an e-mail, password or token. Prove it with an integration test that finds the row by the unencrypted
columns (lesson `action-log-columns-encrypted-at-rest`).

**Applies to**: `foundation/services/accounts.ts` (`createInvitedUser`, `INVITED_ACCOUNT_AUDIT`), any seed, CLI or setup
helper that writes `auth`, `directory` or other platform entities without their command.
