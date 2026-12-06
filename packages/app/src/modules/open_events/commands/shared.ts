// Shared pieces of the entry commands of `open_events` (open tournaments spec *API, Command, and Error Contracts*,
// BR-OE5; #1112): the write transaction, the organiser's authorization of an entry (an entry of an event the caller does
// not organise answers 404 like an unknown one, D-034), the version check, the field errors, the post-commit events, the
// audit entry and the ids-only snapshot. No command is registered here, so any module file may import it.
import { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import { CrudHttpError } from '@open-mercato/shared/lib/crud/errors'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { withAtomicFlush } from '@open-mercato/shared/lib/commands/flush'
import { findOneWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import type { ActingRole } from '@vereino/core'
import { foundationErrors, scopeContract, trustedScopeOf } from '@/modules/foundation'
import type { ClubEventFact } from '../../activities/services/club-event-facts'
import { openEventsErrors } from '../api/errors'
import { OpenEvent, OpenEventCategory, OpenEventEntry } from '../data/entities'
import { emitOpenEventsEvent, type OpenEventsEventId } from '../events'
import type { OpenEventsErrorCode } from '../lib/error-codes'
import { organiserRole, selfPersonOf } from '../lib/organisers'
import { clubEventFact, type OpenEventsScope } from '../services/directory'

export const ENTRY_RESOURCE_KIND = 'open_events.entry'

/** The trusted acting role of an entrant: no person, no session — the slug or the token names the club. */
export const ENTRANT_ROLE = 'system' as const

export const scopeOf = (row: { tenantId: string; organizationId: string }): OpenEventsScope => ({
  tenantId: row.tenantId,
  organizationId: row.organizationId,
})

/** Runs `phase` in one write transaction (the replay transaction when the command bus provides one). */
export async function inWriteTransaction<T>(
  ctx: CommandRuntimeContext,
  label: string,
  phase: (em: EntityManager) => Promise<T>,
): Promise<T> {
  const em = ctx.transactionalEm ?? ctx.container.resolve<EntityManager>('em').fork()
  const box: { value?: T } = {}
  await withAtomicFlush(
    em,
    [
      async () => {
        box.value = await phase(em)
      },
    ],
    { transaction: true, label },
  )
  if (!('value' in box)) throw new Error('[internal] the write transaction produced no result: ' + label)
  return box.value as T
}

/** Throws a coded error that also names the field (the form shows it there). */
export async function throwField(code: OpenEventsErrorCode, field: string): Promise<never> {
  const error = await openEventsErrors.create(code, { field })
  error.body = { ...error.body, fieldErrors: { [field]: String(error.body.error ?? code) } }
  throw error
}

/** The S5.2 version check: the client's `updatedAt` must be the row's (400 without one, 409 when stale). */
export async function assertVersion(row: { updatedAt: Date }, sent: string | null | undefined): Promise<void> {
  const expected = sent ? Date.parse(sent) : Number.NaN
  if (Number.isNaN(expected)) return foundationErrors.throw('lock_token_required')
  if (expected !== row.updatedAt.getTime()) {
    throw new CrudHttpError(409, { error: 'record_modified', code: 'optimistic_lock_conflict' })
  }
}

export type OrganisedEntry = {
  entry: OpenEventEntry
  openEvent: OpenEvent
  category: OpenEventCategory
  fact: ClubEventFact
  scope: OpenEventsScope
  actingRole: ActingRole
  /** The caller's own person (`self` grant), or null: who took the cash of a fee (D-042). */
  selfPersonId: string | null
}

/**
 * BR-OE5: a confirmed entry of the trusted club, row-locked, whose event the caller organises today; anything else
 * (unknown, another club's, unconfirmed, an event the caller does not organise) answers 404 `entry_not_found`.
 */
export async function organisedEntry(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  id: string,
  options: { lock?: boolean } = {},
): Promise<OrganisedEntry> {
  const scope = trustedScopeOf(ctx)
  if (!scope) return openEventsErrors.throw('entry_not_found')
  const entry = await em.findOne(
    OpenEventEntry,
    { id, ...scope, deletedAt: null, state: { $ne: 'unconfirmed' } },
    options.lock === false ? {} : { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true },
  )
  if (!entry) return openEventsErrors.throw('entry_not_found')
  const openEvent = await em.findOne(OpenEvent, { id: entry.openEventId, ...scope, deletedAt: null })
  const category = await em.findOne(OpenEventCategory, { id: entry.categoryId, ...scope })
  if (!openEvent || !category) return openEventsErrors.throw('entry_not_found')
  const fact = await clubEventFact(ctx.container, scope, openEvent.clubEventId, em)
  if (!fact) return openEventsErrors.throw('entry_not_found')
  const grants = await scopeContract.resolve(ctx, { em })
  const actingRole = organiserRole(grants, fact, openEvent.organizerPersonIds)
  if (!actingRole) return openEventsErrors.throw('entry_not_found')
  return { entry, openEvent, category, fact, scope, actingRole, selfPersonId: selfPersonOf(grants) }
}

/** The entry's decrypted contact data, read on a fork so the transactional row keeps its stored columns. */
export function decryptedEntry(em: EntityManager, scope: OpenEventsScope, id: string): Promise<OpenEventEntry | null> {
  return findOneWithDecryption(em.fork(), OpenEventEntry, { id, ...scope, deletedAt: null }, {}, scope)
}

export type EntrySnapshot = {
  id: string
  openEventId: string
  categoryId: string
  kind: string
  state: string
  source: string
  waitingSince: string | null
  confirmedAt: string | null
  decidedAt: string | null
  decidedByUserId: string | null
  closedAt: string | null
  /** The fee's tier, amount (minor units) and cached state (phase 3, #1113); no name, no payer. */
  feeTier: string | null
  feeAmount: number | null
  feeState: string
  /** The check-in on the day (phase 4, #1114): when, how many players and by which user; no name. */
  checkedInAt: string | null
  checkedInPlayers: number | null
  checkedInByUserId: string | null
  updatedAt: string
}

/** Ids, states and times only: never a name, an address or a reason (the audit log keeps no entrant data). */
export function entrySnapshot(row: OpenEventEntry): EntrySnapshot {
  const iso = (value: Date | null | undefined) => (value ? value.toISOString() : null)
  return {
    id: row.id,
    openEventId: row.openEventId,
    categoryId: row.categoryId,
    kind: row.kind,
    state: row.state,
    source: row.source,
    waitingSince: iso(row.waitingSince),
    confirmedAt: iso(row.confirmedAt),
    decidedAt: iso(row.decidedAt),
    decidedByUserId: row.decidedByUserId ?? null,
    closedAt: iso(row.closedAt),
    feeTier: row.feeTier ?? null,
    feeAmount: row.feeAmount ?? null,
    feeState: row.feeState,
    checkedInAt: iso(row.checkedInAt),
    checkedInPlayers: row.checkedInPlayers ?? null,
    checkedInByUserId: row.checkedInByUserId ?? null,
    updatedAt: row.updatedAt.toISOString(),
  }
}

export type EntryCommandResult = {
  entity: OpenEventEntry
  actingRole: ActingRole
  before: EntrySnapshot | null
}

export async function entryLog(args: {
  result: EntryCommandResult
  labelKey: string
  fallback: string
  context?: Record<string, unknown>
}) {
  const { translate } = await resolveTranslations()
  const after = entrySnapshot(args.result.entity)
  return {
    actionLabel: translate(args.labelKey, args.fallback),
    resourceKind: ENTRY_RESOURCE_KIND,
    resourceId: args.result.entity.id,
    tenantId: args.result.entity.tenantId,
    organizationId: args.result.entity.organizationId,
    snapshotBefore: args.result.before,
    snapshotAfter: after,
    payload: { undo: { before: args.result.before, after } },
    context: { actingRole: args.result.actingRole, ...(args.context ?? {}) },
  }
}

/** Emits an `open_events.*` event after commit, persistent, with the trusted scope next to the ids-only payload. */
export function emitAfterCommit(
  eventId: OpenEventsEventId,
  scope: OpenEventsScope,
  payload: Record<string, unknown>,
): Promise<void> {
  return emitOpenEventsEvent(eventId, { ...payload, ...scope }, { persistent: true, ...scope })
}

/** BR-OE4: the accepted entries of each category (`taken`). */
export { acceptedCounts as takenByCategory } from '../services/views'
