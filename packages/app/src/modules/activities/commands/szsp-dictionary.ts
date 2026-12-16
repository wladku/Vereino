// `activities.szsp_event_types.create` and `activities.szsp_event_types.update` (SZSP copy view spec phase 2; owner
// decision on #1021, 2026-12-02): the club administrator maintains the club's SZSP event type and subtype dictionary —
// adds a type or a subtype, edits its label, parent, billable flag, kind, proposed topic and order, and deactivates or
// reactivates it. Codes never change. `activities.szsp_event_types.delete` (REQ-SZ12, SZ-AC-10; owner decision on
// #1639) deletes an entry for good only while no series or session stores its code and no subtype hangs under it
// (409 `szsp_code_in_use` otherwise: deactivate it instead). Create and update seed
// the provisional default first when the club has no dictionary yet, so the first edit never starts from an empty
// list. Club administrator only (`club_admin` grant, club-wide target); the update is versioned by `updated_at` (409
// when stale) and undoable.
import { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { authorizeScoped, type TargetLock } from '@/modules/foundation'
import type { ActingRole } from '@vereino/core'
import { activitiesErrors } from '../api/errors'
import { SzspEventType } from '../data/entities'
import {
  szspDefaultUpdateApplySchema,
  szspEventTypeCreateSchema,
  szspEventTypeDeleteSchema,
  szspEventTypeUpdateSchema,
} from '../data/validators'
import { isSzspCodeInUse, szspEntryError, type SzspDefaultUpdatePlan, type SzspEntry } from '../lib/szsp-dictionary'
import {
  seedSzspDictionary,
  szspDefaultUpdate,
  szspDictionary,
  szspEntryOf,
  szspUsedCodes,
} from '../services/szsp-dictionary'
import { activitiesLog, inWriteTransaction, trustedTenantId } from './shared'

export const SZSP_EVENT_TYPE_RESOURCE_KIND = 'activities.szsp_event_type'

/** The club's whole dictionary as one audited resource (its id is the club's organization id), #1306. */
export const SZSP_DICTIONARY_RESOURCE_KIND = 'activities.szsp_dictionary'

const ADMIN_KINDS = ['club_admin'] as const

export type SzspEventTypeSnapshot = SzspEntry & { id: string; tenantId: string; organizationId: string }

export type SzspEventTypeCommandResult = {
  entity: SzspEventType
  actingRole: ActingRole
  before: SzspEventTypeSnapshot | null
}

function snapshotOf(row: SzspEventType): SzspEventTypeSnapshot {
  return { id: row.id, tenantId: row.tenantId, organizationId: row.organizationId, ...szspEntryOf(row) }
}

/** The club-wide target of a dictionary write: only a `club_admin` grant matches it. */
function clubTarget(id: string, scope: { tenantId: string; organizationId: string }) {
  return { id, ...scope, sectionId: null, groupId: null }
}

/** Checks an entry against the club's dictionary (without the entry itself when edited). */
async function assertEntry(
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
  candidate: Pick<SzspEntry, 'code' | 'parentCode'>,
  mode: 'create' | 'update',
): Promise<void> {
  const entries = (await szspDictionary(em, scope)).filter((item) => mode === 'create' || item.code !== candidate.code)
  const error = szspEntryError(entries, candidate, mode)
  if (error) await activitiesErrors.throw(error)
}

function loadEntry(ctx: CommandRuntimeContext) {
  return (em: EntityManager, id: string, lock: TargetLock): Promise<SzspEventType | null> => {
    const tenantId = trustedTenantId(ctx)
    if (!tenantId) return Promise.resolve(null)
    return em.findOne(SzspEventType, { id, tenantId, deletedAt: null }, lock)
  }
}

const createCommand: CommandHandler<Record<string, unknown>, SzspEventTypeCommandResult> = {
  id: 'activities.szsp_event_types.create',
  isUndoable: false,
  async execute(rawInput, ctx) {
    return inWriteTransaction(ctx, 'activities.szsp_event_types.create', async (em) => {
      const authorized = await authorizeScoped(
        {
          input: szspEventTypeCreateSchema,
          resourceKind: SZSP_EVENT_TYPE_RESOURCE_KIND,
          allowedKinds: ADMIN_KINDS,
          resolveTarget: (_parsed, _entity, scope) => clubTarget(scope.organizationId, scope),
        },
        rawInput,
        ctx,
        em,
      )
      const input = authorized.parsed
      const scope = { tenantId: authorized.tenantId, organizationId: authorized.organizationId }
      await seedSzspDictionary(em, scope)
      const candidate = { code: input.code, parentCode: input.parentCode ?? null }
      await assertEntry(em, scope, candidate, 'create')
      const entries = await szspDictionary(em, scope)
      const now = new Date()
      const row = em.create(SzspEventType, {
        ...scope,
        code: input.code,
        label: input.label,
        parentCode: candidate.parentCode,
        billable: input.billable ?? false,
        kind: input.kind,
        topic: input.topic || null,
        isActive: true,
        position: input.position ?? Math.max(0, ...entries.map((item) => item.position)) + 10,
        createdAt: now,
        updatedAt: now,
      })
      em.persist(row)
      return { entity: row, actingRole: authorized.actingRole, before: null }
    })
  },
  buildLog: ({ result }) =>
    activitiesLog({
      result,
      resourceKind: SZSP_EVENT_TYPE_RESOURCE_KIND,
      labelKey: 'activities.audit.szsp.eventTypes.create',
      fallback: 'Add an SZSP event type',
      after: snapshotOf(result.entity),
    }),
}

const updateCommand: CommandHandler<Record<string, unknown>, SzspEventTypeCommandResult> = {
  id: 'activities.szsp_event_types.update',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const load = loadEntry(ctx)
    return inWriteTransaction(ctx, 'activities.szsp_event_types.update', async (em) => {
      const authorized = await authorizeScoped(
        {
          input: szspEventTypeUpdateSchema,
          resourceKind: SZSP_EVENT_TYPE_RESOURCE_KIND,
          allowedKinds: ADMIN_KINDS,
          loadTarget: (parsed, txEm, lock) => load(txEm, parsed.id, lock),
          resolveTarget: (_parsed, entity) =>
            clubTarget((entity as SzspEventType).id, {
              tenantId: (entity as SzspEventType).tenantId,
              organizationId: (entity as SzspEventType).organizationId,
            }),
          expectedUpdatedAt: (parsed) => parsed.updatedAt,
        },
        rawInput,
        ctx,
        em,
      )
      const row = authorized.entity as SzspEventType
      const patch = authorized.parsed
      const scope = { tenantId: row.tenantId, organizationId: row.organizationId }
      const parentCode = patch.parentCode === undefined ? (row.parentCode ?? null) : patch.parentCode
      await assertEntry(em, scope, { code: row.code, parentCode }, 'update')
      const before = snapshotOf(row)
      row.parentCode = parentCode
      if (patch.label !== undefined) row.label = patch.label
      if (patch.billable !== undefined) row.billable = patch.billable
      if (patch.kind !== undefined) row.kind = patch.kind
      if (patch.topic !== undefined) row.topic = patch.topic || null
      if (patch.isActive !== undefined) row.isActive = patch.isActive
      if (patch.position !== undefined) row.position = patch.position
      row.updatedAt = new Date()
      return { entity: row, actingRole: authorized.actingRole, before }
    })
  },
  buildLog: ({ result }) =>
    activitiesLog({
      result,
      resourceKind: SZSP_EVENT_TYPE_RESOURCE_KIND,
      labelKey: 'activities.audit.szsp.eventTypes.update',
      fallback: 'Edit an SZSP event type',
      after: snapshotOf(result.entity),
    }),
  async authorizeReplay({ ctx, logEntry }) {
    await replayEntry(ctx, logEntry.resourceId)
  },
  async undo({ ctx, logEntry }) {
    const before = logEntry.snapshotBefore as SzspEventTypeSnapshot | null | undefined
    if (!before?.id) throw new Error('[internal] missing SZSP event type snapshot for undo')
    const row = await replayEntry(ctx, before.id)
    row.label = before.label
    row.parentCode = before.parentCode
    row.billable = before.billable
    row.kind = before.kind
    row.topic = before.topic
    row.isActive = before.isActive
    row.position = before.position
    row.updatedAt = new Date()
    await (ctx.transactionalEm as EntityManager).flush()
  },
}

export type SzspEventTypeDeleteResult = {
  entity: { id: string; tenantId: string; organizationId: string }
  actingRole: ActingRole
  before: SzspEventTypeSnapshot
}

/**
 * `activities.szsp_event_types.delete` (REQ-SZ12, SZ-AC-10; owner decision on #1639): deletes an entry of the club's
 * dictionary for good. Club administrator only, versioned by `updated_at` (409 when stale); 409 `szsp_code_in_use` while
 * a series or session of the club stores the code (as type or subtype, cancelled and past sessions included) or a
 * subtype hangs under the type. The row is locked, so a concurrent edit of the same entry waits. Undoable: the undo
 * puts the entry back with its id and fields (409 `szsp_entry_duplicate` when the club added the code again meanwhile,
 * 400 `szsp_entry_parent_invalid` when its type is gone).
 */
const deleteCommand: CommandHandler<Record<string, unknown>, SzspEventTypeDeleteResult> = {
  id: 'activities.szsp_event_types.delete',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const load = loadEntry(ctx)
    return inWriteTransaction(ctx, 'activities.szsp_event_types.delete', async (em) => {
      const authorized = await authorizeScoped(
        {
          input: szspEventTypeDeleteSchema,
          resourceKind: SZSP_EVENT_TYPE_RESOURCE_KIND,
          allowedKinds: ADMIN_KINDS,
          loadTarget: (parsed, txEm, lock) => load(txEm, parsed.id, lock),
          resolveTarget: (_parsed, entity) =>
            clubTarget((entity as SzspEventType).id, {
              tenantId: (entity as SzspEventType).tenantId,
              organizationId: (entity as SzspEventType).organizationId,
            }),
          expectedUpdatedAt: (parsed) => parsed.updatedAt,
        },
        rawInput,
        ctx,
        em,
      )
      const row = authorized.entity as SzspEventType
      const scope = { tenantId: row.tenantId, organizationId: row.organizationId }
      const entries = await szspDictionary(em, scope)
      if (isSzspCodeInUse(entries, row.code, (await szspUsedCodes(em, scope)).get(row.code))) {
        return activitiesErrors.throw('szsp_code_in_use')
      }
      const before = snapshotOf(row)
      em.remove(row)
      return { entity: { id: before.id, ...scope }, actingRole: authorized.actingRole, before }
    })
  },
  buildLog: ({ result }) =>
    activitiesLog({
      result,
      resourceKind: SZSP_EVENT_TYPE_RESOURCE_KIND,
      labelKey: 'activities.audit.szsp.eventTypes.delete',
      fallback: 'Delete an SZSP event type',
      after: null,
    }),
  async undo({ ctx, logEntry }) {
    const before = logEntry.snapshotBefore as SzspEventTypeSnapshot | null | undefined
    const em = ctx.transactionalEm
    if (!before?.id || !em) throw new Error('[internal] missing SZSP event type snapshot for undo')
    const authorized = await authorizeScoped(
      {
        input: szspEventTypeDeleteSchema.pick({ id: true }),
        resourceKind: SZSP_EVENT_TYPE_RESOURCE_KIND,
        allowedKinds: ADMIN_KINDS,
        resolveTarget: (_parsed, _entity, scope) => clubTarget(scope.organizationId, scope),
      },
      { id: before.id },
      ctx,
      em,
      { mode: 'replay' },
    )
    // The snapshot's club must be the caller's own: an entry of another club answers like an unknown one.
    if (authorized.tenantId !== before.tenantId || authorized.organizationId !== before.organizationId) {
      throw new Error('[internal] the SZSP event type snapshot belongs to another club')
    }
    const scope = { tenantId: before.tenantId, organizationId: before.organizationId }
    await assertEntry(em, scope, { code: before.code, parentCode: before.parentCode }, 'create')
    const now = new Date()
    em.persist(
      em.create(SzspEventType, {
        id: before.id,
        ...scope,
        code: before.code,
        label: before.label,
        parentCode: before.parentCode,
        billable: before.billable,
        kind: before.kind,
        topic: before.topic,
        isActive: before.isActive,
        position: before.position,
        createdAt: now,
        updatedAt: now,
      }),
    )
    await em.flush()
  },
}

/** The club's dictionary as the audit log keeps it before and after "Update to the new default". */
export type SzspDictionarySnapshot = { version: string; entries: SzspEventTypeSnapshot[] }

export type SzspDefaultUpdateCommandResult = {
  entity: { id: string; tenantId: string; organizationId: string }
  actingRole: ActingRole
  before: SzspDictionarySnapshot
  after: SzspDictionarySnapshot
  plan: SzspDefaultUpdatePlan
}

/**
 * `activities.szsp_event_types.update_default` (#1306, REQ-SZ12): brings a seeded club's dictionary to the current
 * default as its preview showed it — inserts the missing entries, rewrites the fields of entries still equal to an
 * earlier default, soft-deletes the unused unchanged entries the default dropped — and leaves the club's own entries,
 * its changes and every used entry as they are. The rows are locked and the plan recomputed in the transaction; a
 * default version or row fingerprint other than the preview's answers 409 `szsp_default_update_stale` and changes
 * nothing. One action-log entry with the dictionary before and after; not undoable (the administrator edits back).
 */
const updateDefaultCommand: CommandHandler<Record<string, unknown>, SzspDefaultUpdateCommandResult> = {
  id: 'activities.szsp_event_types.update_default',
  isUndoable: false,
  async execute(rawInput, ctx) {
    return inWriteTransaction(ctx, 'activities.szsp_event_types.update_default', async (em) => {
      const authorized = await authorizeScoped(
        {
          input: szspDefaultUpdateApplySchema,
          resourceKind: SZSP_DICTIONARY_RESOURCE_KIND,
          allowedKinds: ADMIN_KINDS,
          resolveTarget: (_parsed, _entity, scope) => clubTarget(scope.organizationId, scope),
        },
        rawInput,
        ctx,
        em,
      )
      const scope = { tenantId: authorized.tenantId, organizationId: authorized.organizationId }
      const locked = await em.find(
        SzspEventType,
        { ...scope, deletedAt: null },
        { lockMode: LockMode.PESSIMISTIC_WRITE, orderBy: { id: 'asc' } },
      )
      const update = await szspDefaultUpdate(em, scope)
      if (update.version !== authorized.parsed.version || update.fingerprint !== authorized.parsed.fingerprint) {
        return activitiesErrors.throw('szsp_default_update_stale')
      }
      if (!update.offered) return activitiesErrors.throw('szsp_default_update_none')
      const byCode = new Map(locked.map((row) => [row.code, row]))
      const before = { version: update.version, entries: locked.map(snapshotOf) }
      const now = new Date()
      for (const item of update.plan.added) {
        em.persist(em.create(SzspEventType, { ...scope, ...item, createdAt: now, updatedAt: now }))
      }
      for (const { to } of update.plan.changed) {
        const row = byCode.get(to.code) as SzspEventType
        row.label = to.label
        row.parentCode = to.parentCode
        row.billable = to.billable
        row.kind = to.kind
        row.topic = to.topic
        row.position = to.position
        row.updatedAt = now
      }
      for (const item of update.plan.removed) {
        const row = byCode.get(item.code) as SzspEventType
        row.deletedAt = now
        row.updatedAt = now
      }
      await em.flush()
      const after = await em.find(SzspEventType, { ...scope, deletedAt: null }, { orderBy: { id: 'asc' } })
      return {
        entity: { id: scope.organizationId, ...scope },
        actingRole: authorized.actingRole,
        before,
        after: { version: update.version, entries: after.map(snapshotOf) },
        plan: update.plan,
      }
    })
  },
  buildLog: ({ result }) =>
    activitiesLog({
      result,
      resourceKind: SZSP_DICTIONARY_RESOURCE_KIND,
      labelKey: 'activities.audit.szsp.eventTypes.updateDefault',
      fallback: 'Update the SZSP event types to the new default',
      after: result.after,
      context: {
        added: result.plan.added.map((item) => item.code),
        changed: result.plan.changed.map(({ to }) => to.code),
        removed: result.plan.removed.map((item) => item.code),
      },
    }),
}

/** The entry of an undo or redo, re-authorized for the club administrator in the replay transaction. */
async function replayEntry(ctx: CommandRuntimeContext, id: string | null | undefined): Promise<SzspEventType> {
  const em = ctx.transactionalEm
  if (!em || !id) throw new Error('[internal] the SZSP event type replay needs the replay transaction and the id')
  const load = loadEntry(ctx)
  const authorized = await authorizeScoped(
    {
      input: szspEventTypeUpdateSchema.pick({ id: true }),
      resourceKind: SZSP_EVENT_TYPE_RESOURCE_KIND,
      allowedKinds: ADMIN_KINDS,
      loadTarget: (parsed, txEm, lock) => load(txEm, parsed.id, lock),
      resolveTarget: (_parsed, entity) =>
        clubTarget((entity as SzspEventType).id, {
          tenantId: (entity as SzspEventType).tenantId,
          organizationId: (entity as SzspEventType).organizationId,
        }),
    },
    { id },
    ctx,
    em,
    { mode: 'replay' },
  )
  return authorized.entity as SzspEventType
}

registerCommand(createCommand)
registerCommand(updateCommand)
registerCommand(deleteCommand)
registerCommand(updateDefaultCommand)
