// Shared pieces of the `lifts` commands (parent lifts spec *API, Command, and Error Contracts*; #922): the write
// transaction, the order of the checks (lifts on → minor → eligible → consent → notice → open session), the row locks,
// the passengers, the audit entry and the post-commit work. The scope check is `authorizeScoped` with the caller's
// `self` grant: every write acts as the caller's own person; whether that person is the driver, the requester or a
// guardian of a passenger is the record-level check here (never a role name).
import { LockMode, UniqueConstraintViolationException } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { z } from 'zod'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { withAtomicFlush } from '@open-mercato/shared/lib/commands/flush'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import type { ActingRole } from '@vereino/core'
import { authorizeScoped, scopeContract, trustedScopeOf, type TrustedScope } from '@/modules/foundation'
import { liftsErrors } from '../api/errors'
import { LiftNoticeAck, LiftOffer, LiftPassenger, LiftRequest } from '../data/entities'
import { adjustSeatsTaken } from '../data/queries'
import { emitLiftsEvent, type LiftsEventId } from '../events'
import { decidersFor, type CallerView } from '../lib/circle'
import { LIFTS_NOTICE_VERSION } from '../lib/notice'
import { sessionOpen } from '../lib/rules'
import { findPersons, type LiftsScope } from '../services/directory'
import { enqueueNotices, publishNotices, type LiftNotice } from '../services/notify'
import { assertLiftsOn, callerOn, isMinorOn, loadSession, type SessionContext } from '../services/session'

export const OFFER_RESOURCE_KIND = 'lifts.offer'
export const REQUEST_RESOURCE_KIND = 'lifts.request'
const SELF_KINDS = ['self'] as const

/** Runs `phase` in one write transaction (the replay transaction when the command bus provides one). */
export async function inWriteTransaction<T>(
  ctx: CommandRuntimeContext,
  label: string,
  phase: (em: EntityManager) => Promise<T>,
): Promise<T> {
  const em = ctx.transactionalEm ?? ctx.container.resolve<EntityManager>('em').fork()
  const box: { value?: T } = {}
  try {
    await withAtomicFlush(
      em,
      [
        async () => {
          box.value = await phase(em)
        },
      ],
      { transaction: true, label },
    )
  } catch (error: unknown) {
    // The database backstop of LF-D04: one active request or lift per child, session and direction.
    if (error instanceof UniqueConstraintViolationException) {
      const message = error.message
      if (message.includes('lifts_offers_open_driver_unique')) return liftsErrors.throw('lifts_offer_exists')
      return liftsErrors.throw('lifts_passenger_taken')
    }
    if (error instanceof Error && error.message.includes('lifts_offers_seats_taken_check')) {
      return liftsErrors.throw('lifts_seats_full')
    }
    throw error
  }
  if (!('value' in box)) throw new Error('[internal] the write transaction produced no result: ' + label)
  return box.value as T
}

/** The trusted scope of the command, or 404 (an unscoped caller never reaches lifts data). */
export async function liftsScope(ctx: CommandRuntimeContext): Promise<TrustedScope> {
  const scope = trustedScopeOf(ctx)
  if (!scope) return liftsErrors.throw('lifts_session_not_found')
  return scope
}

/** The person the caller is (their `self` grant), read on the transaction's connection. */
export async function callerPersonIdOf(ctx: CommandRuntimeContext, em: EntityManager): Promise<string | null> {
  const grants = await scopeContract.resolve(ctx, { em })
  return grants.find((grant) => grant.kind === 'self')?.ids?.[0] ?? null
}

/** Authorizes the write as the caller's own person (`self` grant) and loads/locks the row when one is named. */
export async function authorizeAsSelf<TSchema extends z.ZodType, TEntity extends object & { updatedAt?: Date }>(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  rawInput: unknown,
  spec: {
    input: TSchema
    resourceKind: string
    personId: string
    loadTarget?: (parsed: z.output<TSchema>, em: EntityManager) => Promise<TEntity | null>
    expectedUpdatedAt?: (parsed: z.output<TSchema>) => string | undefined
  },
) {
  return authorizeScoped<TSchema, TEntity>(
    {
      input: spec.input,
      resourceKind: spec.resourceKind,
      allowedKinds: SELF_KINDS,
      ...(spec.loadTarget ? { loadTarget: spec.loadTarget } : {}),
      resolveTarget: (_parsed, entity, scope) => ({
        id: (entity as { id?: string } | null)?.id ?? spec.personId,
        ...scope,
        personId: spec.personId,
      }),
      expectedUpdatedAt: spec.expectedUpdatedAt,
    },
    rawInput,
    ctx,
    em,
  )
}

export type WriteContext = {
  scope: LiftsScope
  timeZone: string
  personId: string
  userId: string | null
  now: Date
}

/** Lifts on (404) and the caller's person; the first checks of every write. */
export async function prepareWrite(ctx: CommandRuntimeContext, em: EntityManager): Promise<WriteContext> {
  const scope = await liftsScope(ctx)
  const timeZone = await assertLiftsOn(ctx.container, scope, em)
  const personId = await callerPersonIdOf(ctx, em)
  if (!personId) return liftsErrors.throw('lifts_session_not_found')
  return { scope, timeZone, personId, userId: ctx.auth?.sub ?? null, now: new Date() }
}

/** The session with its circle, or 404. */
export async function sessionFor(
  ctx: CommandRuntimeContext,
  write: WriteContext,
  occurrenceId: string,
  em: EntityManager,
): Promise<SessionContext> {
  const context = await loadSession(ctx.container, write.scope, occurrenceId, write.timeZone, em, write.now)
  if (!context) return liftsErrors.throw('lifts_session_not_found')
  return context
}

/**
 * The writer checks in the spec's order: a minor writes nothing (403), a person outside the session reads it as
 * unknown (404), an eligible person without the consent is refused (403); staff need no consent (LF-D03).
 */
export async function assertWriter(
  ctx: CommandRuntimeContext,
  write: WriteContext,
  context: SessionContext,
  em: EntityManager,
): Promise<CallerView> {
  const own = (await findPersons(ctx.container, write.scope, [write.personId], em)).get(write.personId)
  if (isMinorOn(own?.birthDate, context.today)) return liftsErrors.throw('lifts_minor_read_only')
  const view = await callerOn(context, write.personId)
  if (!view.eligible) return liftsErrors.throw('lifts_session_not_found')
  if (!view.member) return liftsErrors.throw('lifts_consent_required')
  return view
}

/** 409 `lifts_notice_required` until the person acknowledged the current notice (REQ-LF11). */
export async function assertNoticeAcknowledged(em: EntityManager, write: WriteContext): Promise<void> {
  const ack = await em.findOne(
    LiftNoticeAck,
    { ...write.scope, personId: write.personId, noticeVersion: LIFTS_NOTICE_VERSION, deletedAt: null },
    { fields: ['id'] },
  )
  if (!ack) return liftsErrors.throw('lifts_notice_required')
}

/** 409 `lifts_session_closed` once the session started or is no longer planned (LF-D07). */
export async function assertSessionOpen(context: SessionContext, now: Date): Promise<void> {
  if (!sessionOpen(context.session, now)) return liftsErrors.throw('lifts_session_closed')
}

/** All writer checks of a session write. */
export async function checkedWriter(
  ctx: CommandRuntimeContext,
  write: WriteContext,
  context: SessionContext,
  em: EntityManager,
): Promise<CallerView> {
  const view = await assertWriter(ctx, write, context, em)
  await assertNoticeAcknowledged(em, write)
  await assertSessionOpen(context, write.now)
  return view
}

export function lockedOffer(em: EntityManager, scope: LiftsScope, id: string): Promise<LiftOffer | null> {
  return em.findOne(LiftOffer, { id, ...scope, deletedAt: null }, { lockMode: LockMode.PESSIMISTIC_WRITE })
}

export function lockedRequest(em: EntityManager, scope: LiftsScope, id: string): Promise<LiftRequest | null> {
  return em.findOne(LiftRequest, { id, ...scope, deletedAt: null }, { lockMode: LockMode.PESSIMISTIC_WRITE })
}

export async function passengersOf(em: EntityManager, scope: LiftsScope, requestId: string): Promise<LiftPassenger[]> {
  return em.find(LiftPassenger, { ...scope, requestId, deletedAt: null }, { orderBy: { createdAt: 'asc', id: 'asc' } })
}

/** Marks the passengers of a request inactive (the request left `open` / `proposed` / `agreed`). */
export async function releasePassengers(em: EntityManager, scope: LiftsScope, requestId: string): Promise<void> {
  for (const row of await passengersOf(em, scope, requestId)) row.active = false
}

/** Frees the seats an agreed request holds on its offer (row-locked first). */
export async function freeSeatsOf(
  em: EntityManager,
  scope: LiftsScope,
  request: LiftRequest,
  passengers: number,
): Promise<void> {
  if (request.status !== 'agreed' || !request.offerId) return
  const offer = await lockedOffer(em, scope, request.offerId)
  if (!offer) return
  const delta = -Math.min(passengers, offer.seatsTaken)
  await adjustSeatsTaken(em, scope, offer.id, delta)
}

/** The people who decide for a request: its requester and the consenting guardians of its passengers. */
export function requestSide(
  context: SessionContext,
  request: LiftRequest,
  passengerIds: readonly string[],
): Set<string> {
  const side = decidersFor(context.circle, passengerIds)
  side.add(request.requesterPersonId)
  return side
}

/** Ids, statuses and times only: never a place, a message or a phone (the audit log keeps no free text). */
export function requestSnapshot(row: LiftRequest) {
  return {
    id: row.id,
    occurrenceId: row.occurrenceId,
    direction: row.direction,
    status: row.status,
    audience: row.audience,
    targetOfferId: row.targetOfferId ?? null,
    proposedOfferId: row.proposedOfferId ?? null,
    offerId: row.offerId ?? null,
    needsConfirmation: row.needsConfirmation,
    updatedAt: row.updatedAt.toISOString(),
  }
}

export function offerSnapshot(row: LiftOffer) {
  return {
    id: row.id,
    occurrenceId: row.occurrenceId,
    direction: row.direction,
    status: row.status,
    seats: row.seats,
    driverKind: row.driverKind,
    updatedAt: row.updatedAt.toISOString(),
  }
}

export type LiftsCommandResult = {
  kind: 'offer' | 'request'
  id: string
  ids?: string[]
  status: string
  updatedAt: string
  scope: LiftsScope
  actingRole: ActingRole
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  dispatchIds: string[]
  events: Array<{ id: LiftsEventId; payload: Record<string, unknown> }>
}

/** After the commit: the events and the published notices. */
export async function afterCommit(ctx: CommandRuntimeContext, result: LiftsCommandResult): Promise<void> {
  for (const event of result.events) {
    await emitLiftsEvent(event.id, { ...event.payload, ...result.scope }, { persistent: true, ...result.scope })
  }
  await publishNotices(ctx.container, result.scope, result.dispatchIds)
}

export async function liftsLog(result: LiftsCommandResult, labelKey: string, fallback: string) {
  const { translate } = await resolveTranslations()
  return {
    actionLabel: translate(labelKey, fallback),
    resourceKind: result.kind === 'offer' ? OFFER_RESOURCE_KIND : REQUEST_RESOURCE_KIND,
    resourceId: result.id,
    tenantId: result.scope.tenantId,
    organizationId: result.scope.organizationId,
    snapshotBefore: result.before,
    snapshotAfter: result.after,
    context: { actingRole: result.actingRole },
  }
}

/** Enqueues the notices of a write in its transaction. */
export function notify(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  write: WriteContext,
  context: SessionContext,
  actingRole: ActingRole,
  notices: readonly LiftNotice[],
): Promise<string[]> {
  return enqueueNotices(
    em,
    {
      container: ctx.container,
      scope: write.scope,
      session: context.session,
      timeZone: context.timeZone,
      actor: { userId: write.userId, actingRole, personId: write.personId },
    },
    notices,
  )
}

/** The acting role recorded for a member write: the caller acts as their own person. */
export const SELF_ROLE: ActingRole = 'self'
