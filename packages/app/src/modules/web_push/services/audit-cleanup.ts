// One-off clean-up of the action-log entries of subscribing and removing a device written before #1271 (#1287; owner
// decision on #1260, 2026-12-07). Before #1271 the command bus kept each command's input as its redo payload, and that
// input holds the push endpoint and the `p256dh`/`auth` keys. This clears `command_payload` of those entries; the
// entries themselves (actor, time, command id, label, snapshots) stay.
//
// The entries are matched by `resource_kind = 'web_push.subscription'` only: `command_id` and `command_payload` are
// encrypted at rest (lesson `action-log-columns-encrypted-at-rest`), and only the subscribe and remove commands write
// that resource kind. The statement reads nothing back and writes only a null, across every tenant of the database
// (shell only, run once per environment by the operator; AGENTS.md, owner decision on #1260). It prints counts only.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { ActionLog } from '@open-mercato/core/modules/audit_logs/data/entities'

export const SUBSCRIPTION_RESOURCE_KIND = 'web_push.subscription'

export type AuditCleanupReport = {
  mode: 'dry-run' | 'apply'
  /** Entries of subscribing or removing a device. */
  entries: number
  /** Of those, entries that still hold a stored command payload (before the run). */
  withPayload: number
  /** Entries whose payload this run cleared (0 in a dry run). */
  cleared: number
}

export async function auditCleanup(container: AwilixContainer, apply: boolean): Promise<AuditCleanupReport> {
  const em = container.resolve<EntityManager>('em').fork()
  const kind = { resourceKind: SUBSCRIPTION_RESOURCE_KIND }
  const withStoredPayload = { ...kind, commandPayload: { $ne: null } }
  const entries = await em.count(ActionLog, kind)
  const withPayload = await em.count(ActionLog, withStoredPayload)
  const cleared =
    apply && withPayload > 0 ? await em.nativeUpdate(ActionLog, withStoredPayload, { commandPayload: null }) : 0
  return { mode: apply ? 'apply' : 'dry-run', entries, withPayload, cleared }
}
