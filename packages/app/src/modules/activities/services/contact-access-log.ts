// The operator reads of `activities_contact_access_log` (REQ-037, DD-39; foundation II P-28; #34): the newest reads of
// guardian contacts for a club's data-protection request, and the deployment self-check of the `append_only` guard on
// the newest row — a change and a delete inside a transaction that is always rolled back. Used by `cli.ts`.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { ContactAccessLog } from '../data/entities'
import type { ActivitiesScope } from './directory'

export type ContactAccessLogEntry = Pick<
  ContactAccessLog,
  'id' | 'createdAt' | 'actorUserId' | 'actingRole' | 'resourceKind' | 'resourceIds' | 'purpose'
> & {
  /** The session of a read from its attendance list; null for a read from the group page. */
  occurrenceId: string | null
  /** The group of a read from the coach's group page (#1801); null for a read from a session. */
  groupId: string | null
}

/** Which reads to list: of one session, of one group's page, or (neither) every read of the organization. */
export type ContactAccessLogFilter = { occurrenceId?: string; groupId?: string }

/** The newest 100 rows of the organization (narrowed by `filter`), newest first. */
export async function listContactAccessLog(
  container: AwilixContainer,
  scope: ActivitiesScope,
  filter: ContactAccessLogFilter = {},
): Promise<ContactAccessLogEntry[]> {
  const em = container.resolve<EntityManager>('em').fork()
  const rows = await em.find(
    ContactAccessLog,
    {
      ...scope,
      ...(filter.occurrenceId ? { occurrenceId: filter.occurrenceId } : {}),
      ...(filter.groupId ? { groupId: filter.groupId } : {}),
    },
    { orderBy: { createdAt: 'desc', id: 'desc' }, limit: 100 },
  )
  return rows.map((row) => ({
    id: row.id,
    createdAt: row.createdAt,
    actorUserId: row.actorUserId,
    actingRole: row.actingRole,
    occurrenceId: row.occurrenceId ?? null,
    groupId: row.groupId ?? null,
    resourceKind: row.resourceKind,
    resourceIds: row.resourceIds,
    purpose: row.purpose,
  }))
}

export type AppendOnlyCheck = { rowId: string | null; update: string | null; delete: string | null }

/** The coded error of a refused write, or null when it went through. */
async function refusalCode(write: () => Promise<void>): Promise<string | null> {
  try {
    await write()
    return null
  } catch (error: unknown) {
    const body = (error as { body?: { code?: unknown } }).body
    return typeof body?.code === 'string' ? body.code : 'uncoded'
  }
}

class RollbackProbe extends Error {}

/** Tries to change and to delete the newest row in a rolled-back transaction; `append_only` twice when guarded. */
export async function checkAppendOnly(container: AwilixContainer, scope: ActivitiesScope): Promise<AppendOnlyCheck> {
  const em = container.resolve<EntityManager>('em').fork()
  const newest = await em.findOne(ContactAccessLog, scope, { orderBy: { createdAt: 'desc', id: 'desc' } })
  const result: AppendOnlyCheck = { rowId: newest?.id ?? null, update: null, delete: null }
  if (!newest) return result
  try {
    await em.transactional(async (tx) => {
      const row = await tx.findOneOrFail(ContactAccessLog, { id: newest.id, ...scope })
      result.update = await refusalCode(async () => {
        row.purpose = `${row.purpose}-probe`
        await tx.flush()
      })
      tx.clear()
      const again = await tx.findOneOrFail(ContactAccessLog, { id: newest.id, ...scope })
      result.delete = await refusalCode(async () => {
        tx.remove(again)
        await tx.flush()
      })
      throw new RollbackProbe()
    })
  } catch (error: unknown) {
    if (!(error instanceof RollbackProbe)) throw error
  }
  return result
}
