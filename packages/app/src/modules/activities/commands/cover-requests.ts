// Coach-to-coach cover requests (coach substitutions spec phase 1: REQ-CS01…CS04, BR-CS1…BR-CS5, DD-CS01…DD-CS05,
// *API, Command, and Error Contracts*; #1581):
// - `activities.cover_requests.open` — the session's coach asks for cover on a planned session that has not started
//   (422 `cover_not_allowed` with `problem`), once at a time (409 `cover_request_exists`); the session keeps its coach;
// - `activities.cover_requests.accept` — a free coach candidate of the club takes an open request before the deadline:
//   the first acceptance wins (409 `cover_request_taken` for the next; a request withdrawn, expired or superseded meanwhile
//   answers `cover_request_withdrawn`, `_expired` or `_superseded`, #1605), a non-candidate gets 422 `cover_not_candidate`,
//   a busy one 409 `occurrence_coach_conflict`. Under the club setting `cover_confirmation = automatic` the acceptance
//   is the confirmation (`acting_role` `coach`);
// - `activities.cover_requests.confirm` / `.decline` — a coordinator of the session's section or an administrator
//   decides an accepted request; the confirmation applies the substitution through `applySubstitution` (DD-CS05), so
//   history, event and report are those of an assignment;
// - `activities.cover_requests.withdraw` — the requester ends their own open or accepted request;
// - `activities.cover_requests.settle` — the `activities:cover-requests` job (every 15 minutes; `system_job` only):
//   at the deadline (2 h before the start) an accepted request is confirmed (decided by the acceptor) and an open one
//   expires into a reported absence; 24 h before the start the coordinators are told once about a request still open.
// Every write takes one lock order: the session row, the schedule lock, then the request row. A decision on a request
// that changed meanwhile (status or version) answers 409 `cover_request_changed`. Not undoable: each step has its
// counter-step (withdraw; an assignment back to the own coach), and the history is append-only.
import { LockMode, UniqueConstraintViolationException } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import { z } from 'zod'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { notFound as notFoundError } from '@open-mercato/shared/lib/crud/errors'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { getTelemetryRuntime } from '@open-mercato/shared/lib/telemetry/runtime'
import type { ActingRole, GrantKind } from '@vereino/core'
import { authorizeScoped, foundationErrors, scopeContract, scopeDenialCode } from '@/modules/foundation'
import { activitiesErrors } from '../api/errors'
import { CoverRequest, Occurrence } from '../data/entities'
import { lockSchedule } from '../data/queries'
import {
  coverRequestDeclineSchema,
  coverRequestDecisionSchema,
  coverRequestOpenSchema,
  settleCoverRequestsSchema,
} from '../data/validators'
import {
  ACTIVE_COVER_STATUSES,
  COVER_ACCEPT_ERROR_CODES,
  coverAcceptProblem,
  coverDecisionAllowed,
  coverJobHorizon,
  coverOpenProblem,
  coverSettlement,
  coverStillOpenDue,
  type CoverDecision,
  type CoverRequestStatus,
} from '../lib/cover-requests'
import { reasonOrNull, type SubstitutionKind } from '../lib/substitutions'
import { notifyCoverStillOpen } from '../services/cover-notice'
import { coverConfirmationOf, selfOf } from '../services/cover-requests'
import { coachCandidateIds } from '../services/directory'
import { appendSubstitutionEntry, applySubstitution, assertCoachFree } from '../services/substitution-writes'
import { OCCURRENCE_RESOURCE_KIND } from './occurrences'
import {
  PLAN_KINDS,
  activitiesLog,
  emitAfterCommit,
  inWriteTransaction,
  scheduleTarget,
  selfPersonId,
  trustedTenantId,
} from './shared'
import { emitCoachEvent, type SubstitutionCommandResult } from './substitutions'

const logger = createLogger('activities').child({ component: 'cover-requests' })

export const COVER_REQUEST_RESOURCE_KIND = 'activities.cover_request'

/** A coordinator of the session's section or an administrator confirms and declines (DD-CS04). */
const CONFIRM_KINDS: readonly GrantKind[] = PLAN_KINDS

export type CoverRequestSnapshot = {
  id: string
  occurrenceId: string
  status: CoverRequestStatus
  requestedByPersonId: string
  acceptedByPersonId: string | null
  decidedByPersonId: string | null
  substitutionEntryId: string | null
}

/** The audit snapshot of a request — never the note. */
export function coverRequestSnapshot(row: CoverRequest): CoverRequestSnapshot {
  return {
    id: row.id,
    occurrenceId: row.occurrenceId,
    status: row.status,
    requestedByPersonId: row.requestedByPersonId,
    acceptedByPersonId: row.acceptedByPersonId ?? null,
    decidedByPersonId: row.decidedByPersonId ?? null,
    substitutionEntryId: row.substitutionEntryId ?? null,
  }
}

/** The substitution a confirmation wrote, for the `coach_changed` event. */
type AppliedCover = { entryId: string; kind: SubstitutionKind; previousCoachPersonId: string | null }

export type CoverRequestCommandResult = {
  entity: CoverRequest
  actingRole: ActingRole
  before: CoverRequestSnapshot | null
  occurrence: Occurrence
  /** The confirmation's substitution (confirm, or accept under `automatic`). */
  applied: AppliedCover | null
}

type CoverEventId =
  | 'activities.cover_request.opened'
  | 'activities.cover_request.accepted'
  | 'activities.cover_request.confirmed'
  | 'activities.cover_request.declined'
  | 'activities.cover_request.withdrawn'
  | 'activities.cover_request.expired'

/** Ids and scope only (never the note); `actorUserId` lets the notices skip the person who acted. */
async function emitCoverEvent(eventId: CoverEventId, row: CoverRequest, actorUserId: string | null): Promise<void> {
  await emitAfterCommit(
    eventId,
    { tenantId: row.tenantId, organizationId: row.organizationId },
    {
      id: row.id,
      occurrenceId: row.occurrenceId,
      status: row.status,
      requestedByPersonId: row.requestedByPersonId,
      acceptedByPersonId: row.acceptedByPersonId ?? null,
      decidedByPersonId: row.decidedByPersonId ?? null,
      actorUserId,
      updatedAt: row.updatedAt.toISOString(),
    },
  )
}

/** The `coach_changed` (or `coach_unassigned`) event of a substitution the request wrote. */
async function emitSubstitution(
  eventId: 'activities.occurrence.coach_changed' | 'activities.occurrence.coach_unassigned',
  occurrence: Occurrence,
  applied: AppliedCover,
  actingRole: ActingRole,
  ctx: CommandRuntimeContext,
): Promise<void> {
  const result: SubstitutionCommandResult = {
    entity: occurrence,
    actingRole,
    before: null,
    entryId: applied.entryId,
    kind: applied.kind,
    previousCoachPersonId: applied.previousCoachPersonId,
    newCoachPersonId: occurrence.coachPersonId ?? null,
  }
  await emitCoachEvent(eventId, result, ctx)
}

/** The person the caller is, read on the transaction's connection. */
async function callerPersonIdOf(ctx: CommandRuntimeContext, em: EntityManager): Promise<string | null> {
  return selfOf(await scopeContract.resolve(ctx, { em }))
}

/** The request id of any cover input; the command's own schema validates the rest. */
const requestIdSchema = z.object({ id: z.uuid() })

/** The request of the caller's club, unlocked (only to learn its session), or null. */
async function peekRequest(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  id: string,
): Promise<Pick<CoverRequest, 'id' | 'occurrenceId' | 'tenantId' | 'requestedByPersonId'> | null> {
  const tenantId = trustedTenantId(ctx)
  if (!tenantId) return null
  return em.findOne(
    CoverRequest,
    { id, tenantId, deletedAt: null },
    { fields: ['id', 'occurrenceId', 'tenantId', 'requestedByPersonId'] },
  )
}

/** Locks the request after the session and the schedule lock; null when it vanished. */
async function lockRequest(em: EntityManager, occurrence: Occurrence, id: string): Promise<CoverRequest | null> {
  await lockSchedule(em, occurrence.organizationId)
  return em.findOne(
    CoverRequest,
    { id, tenantId: occurrence.tenantId, organizationId: occurrence.organizationId, deletedAt: null },
    { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true },
  )
}

async function notFound(): Promise<never> {
  const { translate } = await resolveTranslations()
  throw notFoundError(translate('foundation.errors.not_found', 'Not found'))
}

/** 409 `cover_request_changed` when the client saw another version, or the request may not take `decision`. */
async function assertDecidable(
  row: CoverRequest,
  decision: CoverDecision,
  updatedAt: string | undefined,
): Promise<void> {
  if (updatedAt && Date.parse(updatedAt) !== row.updatedAt.getTime()) {
    await activitiesErrors.throw('cover_request_changed', { status: row.status })
  }
  if (!coverDecisionAllowed(row.status, decision)) {
    await activitiesErrors.throw('cover_request_changed', { status: row.status })
  }
}

/**
 * The session still belongs to the requester and has not started — else the request cannot be confirmed (it was
 * superseded meanwhile by a path this module does not see, such as a series edit): 409 `cover_request_changed`.
 */
async function assertSessionHeld(occurrence: Occurrence, row: CoverRequest, now: Date): Promise<void> {
  if (
    occurrence.status !== 'planned' ||
    occurrence.coachPersonId !== row.requestedByPersonId ||
    occurrence.startAt.getTime() <= now.getTime()
  ) {
    await activitiesErrors.throw('cover_request_changed', { status: row.status })
  }
}

/** Confirms an accepted request: the acceptor becomes the session's coach through the assignment path (DD-CS05). */
async function confirmRequest(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  occurrence: Occurrence,
  row: CoverRequest,
  decision: { decidedByPersonId: string; actingRole: string },
): Promise<AppliedCover> {
  const acceptor = row.acceptedByPersonId as string
  const scope = { tenantId: occurrence.tenantId, organizationId: occurrence.organizationId }
  if (!(await coachCandidateIds(ctx.container, scope, occurrence.occurrenceDate, em)).includes(acceptor)) {
    await activitiesErrors.throw('cover_not_candidate')
  }
  const applied = await applySubstitution(em, occurrence, {
    coachPersonId: acceptor,
    reason: null,
    decidedByPersonId: decision.decidedByPersonId,
    actingRole: decision.actingRole,
    exceptCoverRequestId: row.id,
  })
  const now = new Date()
  row.status = 'confirmed'
  row.decidedByPersonId = decision.decidedByPersonId
  row.decidedAt = now
  row.actingRole = decision.actingRole
  row.substitutionEntryId = applied.entry.id
  row.updatedAt = now
  await em.flush()
  return { entryId: applied.entry.id, kind: applied.kind, previousCoachPersonId: applied.previousCoachPersonId }
}

function coverLog(labelKey: string, fallback: string) {
  return ({ result }: { result: CoverRequestCommandResult }) =>
    activitiesLog({
      result,
      resourceKind: COVER_REQUEST_RESOURCE_KIND,
      labelKey,
      fallback,
      after: coverRequestSnapshot(result.entity),
      parent: { resourceKind: OCCURRENCE_RESOURCE_KIND, resourceId: result.entity.occurrenceId },
      context: result.applied ? { substitutionEntryId: result.applied.entryId } : undefined,
    })
}

function isUniqueViolation(error: unknown): boolean {
  if (error instanceof UniqueConstraintViolationException) return true
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === '23505'
}

const openCommand: CommandHandler<Record<string, unknown>, CoverRequestCommandResult> = {
  id: 'activities.cover_requests.open',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'activities.cover_requests.open', async (em) => {
      const callerPersonId = await callerPersonIdOf(ctx, em)
      const authorized = await authorizeScoped(
        {
          input: coverRequestOpenSchema,
          resourceKind: OCCURRENCE_RESOURCE_KIND,
          allowedKinds: ['self'],
          lock: 'none',
          loadTarget: (parsed, txEm, lock) => {
            const tenantId = trustedTenantId(ctx)
            return tenantId
              ? txEm.findOne(Occurrence, { id: parsed.id, tenantId, deletedAt: null }, lock)
              : Promise.resolve(null)
          },
          // The caller acts as themself; whether they coach the session is the 422 below (BR-CS1).
          resolveTarget: (_parsed, entity) => {
            const row = entity as Occurrence
            return { id: row.id, tenantId: row.tenantId, organizationId: row.organizationId, personId: callerPersonId }
          },
        },
        rawInput,
        ctx,
        em,
      )
      const occurrence = authorized.entity as Occurrence
      const now = new Date()
      const problem = coverOpenProblem(occurrence, callerPersonId, now)
      if (problem) await activitiesErrors.throw('cover_not_allowed', { problem })
      const scope = { tenantId: occurrence.tenantId, organizationId: occurrence.organizationId }
      const active = await em.count(CoverRequest, {
        ...scope,
        occurrenceId: occurrence.id,
        status: { $in: [...ACTIVE_COVER_STATUSES] },
      })
      if (active > 0) await activitiesErrors.throw('cover_request_exists')
      const row = em.create(CoverRequest, {
        ...scope,
        occurrenceId: occurrence.id,
        requestedByPersonId: callerPersonId as string,
        note: reasonOrNull(authorized.parsed.note),
        status: 'open',
      })
      em.persist(row)
      try {
        await em.flush()
      } catch (error: unknown) {
        if (isUniqueViolation(error)) await activitiesErrors.throw('cover_request_exists')
        throw error
      }
      return { entity: row, actingRole: 'coach' as const, before: null, occurrence, applied: null }
    })
    await emitCoverEvent('activities.cover_request.opened', result.entity, ctx.auth?.sub ?? null)
    return result
  },
  buildLog: async (args) => ({
    ...(await coverLog('activities.audit.coverRequests.open', 'Ask for cover')(args)),
    // No redo input: the raw input holds a free-text note about a coach's absence (#1664).
    replayable: false,
  }),
}

const acceptCommand: CommandHandler<Record<string, unknown>, CoverRequestCommandResult> = {
  id: 'activities.cover_requests.accept',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'activities.cover_requests.accept', async (em) => {
      const callerPersonId = await callerPersonIdOf(ctx, em)
      const parsedId = requestIdSchema.safeParse(rawInput)
      const peek = parsedId.success ? await peekRequest(ctx, em, parsedId.data.id) : null
      const authorized = await authorizeScoped(
        {
          input: coverRequestDecisionSchema,
          resourceKind: COVER_REQUEST_RESOURCE_KIND,
          allowedKinds: ['self'],
          lock: 'none',
          loadTarget: (_parsed, txEm, lock) =>
            peek
              ? txEm.findOne(Occurrence, { id: peek.occurrenceId, tenantId: peek.tenantId, deletedAt: null }, lock)
              : Promise.resolve(null),
          resolveTarget: (parsed, entity) => {
            const row = entity as Occurrence
            return {
              id: parsed.id,
              tenantId: row.tenantId,
              organizationId: row.organizationId,
              personId: callerPersonId,
            }
          },
        },
        rawInput,
        ctx,
        em,
      )
      const occurrence = authorized.entity as Occurrence
      const row = await lockRequest(em, occurrence, authorized.parsed.id)
      if (!row) return notFound()
      const before = coverRequestSnapshot(row)
      const now = new Date()
      const problem = coverAcceptProblem(row, occurrence.startAt, now)
      if (problem) await activitiesErrors.throw(COVER_ACCEPT_ERROR_CODES[problem], { status: row.status })
      const acceptor = callerPersonId as string
      const scope = { tenantId: occurrence.tenantId, organizationId: occurrence.organizationId }
      if (
        acceptor === row.requestedByPersonId ||
        !(await coachCandidateIds(ctx.container, scope, occurrence.occurrenceDate, em)).includes(acceptor)
      ) {
        await activitiesErrors.throw('cover_not_candidate')
      }
      // BR-CS2: busy with a planned session or another accepted request at that time.
      await assertCoachFree(em, scope, occurrence, acceptor, { exceptCoverRequestId: row.id })
      row.status = 'accepted'
      row.acceptedByPersonId = acceptor
      row.acceptedAt = now
      row.updatedAt = now
      await em.flush()
      let applied: AppliedCover | null = null
      if ((await coverConfirmationOf(ctx, scope, em)) === 'automatic') {
        // DD-CS04: the acceptance is the confirmation, decided by the acceptor as a coach.
        await assertSessionHeld(occurrence, row, now)
        applied = await confirmRequest(ctx, em, occurrence, row, { decidedByPersonId: acceptor, actingRole: 'coach' })
      }
      return { entity: row, actingRole: 'coach' as const, before, occurrence, applied }
    })
    const actor = ctx.auth?.sub ?? null
    await emitCoverEvent('activities.cover_request.accepted', result.entity, actor)
    if (result.applied) {
      await emitCoverEvent('activities.cover_request.confirmed', result.entity, actor)
      await emitSubstitution('activities.occurrence.coach_changed', result.occurrence, result.applied, 'coach', ctx)
    }
    return result
  },
  buildLog: coverLog('activities.audit.coverRequests.accept', 'Take over a colleague’s session'),
}

/** Confirm and decline: a coordinator of the session's section or an administrator, on an accepted request. */
function decisionCommand(
  decision: 'confirm' | 'decline',
): CommandHandler<Record<string, unknown>, CoverRequestCommandResult> {
  const id = `activities.cover_requests.${decision}`
  const schema = decision === 'confirm' ? coverRequestDecisionSchema : coverRequestDeclineSchema
  return {
    id,
    isUndoable: false,
    async execute(rawInput, ctx) {
      const result = await inWriteTransaction(ctx, id, async (em) => {
        const parsedId = requestIdSchema.safeParse(rawInput)
        const peek = parsedId.success ? await peekRequest(ctx, em, parsedId.data.id) : null
        const authorized = await authorizeScoped(
          {
            input: schema,
            resourceKind: COVER_REQUEST_RESOURCE_KIND,
            allowedKinds: CONFIRM_KINDS,
            lock: 'none',
            loadTarget: (_parsed, txEm, lock) =>
              peek
                ? txEm.findOne(Occurrence, { id: peek.occurrenceId, tenantId: peek.tenantId, deletedAt: null }, lock)
                : Promise.resolve(null),
            resolveTarget: (_parsed, entity) => scheduleTarget(entity as Occurrence, (entity as Occurrence).id),
          },
          rawInput,
          ctx,
          em,
        )
        const occurrence = authorized.entity as Occurrence
        const decidedByPersonId = selfPersonId(authorized.scope)
        if (!decidedByPersonId) return foundationErrors.throw(scopeDenialCode(authorized.scope))
        const row = await lockRequest(em, occurrence, authorized.parsed.id)
        if (!row) return notFound()
        const before = coverRequestSnapshot(row)
        await assertDecidable(row, decision, authorized.parsed.updatedAt)
        const now = new Date()
        let applied: AppliedCover | null = null
        if (decision === 'confirm') {
          await assertSessionHeld(occurrence, row, now)
          applied = await confirmRequest(ctx, em, occurrence, row, {
            decidedByPersonId,
            actingRole: authorized.actingRole,
          })
        } else {
          row.status = 'declined'
          row.decidedByPersonId = decidedByPersonId
          row.decidedAt = now
          row.actingRole = authorized.actingRole
          row.updatedAt = now
          await em.flush()
        }
        return { entity: row, actingRole: authorized.actingRole, before, occurrence, applied }
      })
      const actor = ctx.auth?.sub ?? null
      if (result.applied) {
        await emitCoverEvent('activities.cover_request.confirmed', result.entity, actor)
        await emitSubstitution(
          'activities.occurrence.coach_changed',
          result.occurrence,
          result.applied,
          result.actingRole,
          ctx,
        )
      } else {
        await emitCoverEvent('activities.cover_request.declined', result.entity, actor)
      }
      return result
    },
    buildLog:
      decision === 'confirm'
        ? coverLog('activities.audit.coverRequests.confirm', 'Confirm a cover')
        : async (args) => ({
            ...(await coverLog('activities.audit.coverRequests.decline', 'Decline a cover')(args)),
            // No redo input: the raw input holds a free-text decline reason (#1664).
            replayable: false,
          }),
  }
}

const withdrawCommand: CommandHandler<Record<string, unknown>, CoverRequestCommandResult> = {
  id: 'activities.cover_requests.withdraw',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'activities.cover_requests.withdraw', async (em) => {
      const parsedId = requestIdSchema.safeParse(rawInput)
      const peek = parsedId.success ? await peekRequest(ctx, em, parsedId.data.id) : null
      const requester = peek?.requestedByPersonId ?? null
      const authorized = await authorizeScoped(
        {
          input: coverRequestDecisionSchema,
          resourceKind: COVER_REQUEST_RESOURCE_KIND,
          allowedKinds: ['self'],
          lock: 'none',
          loadTarget: (_parsed, txEm, lock) =>
            peek
              ? txEm.findOne(Occurrence, { id: peek.occurrenceId, tenantId: peek.tenantId, deletedAt: null }, lock)
              : Promise.resolve(null),
          resolveTarget: (parsed, entity) => {
            const row = entity as Occurrence
            return { id: parsed.id, tenantId: row.tenantId, organizationId: row.organizationId, personId: requester }
          },
        },
        rawInput,
        ctx,
        em,
      )
      const occurrence = authorized.entity as Occurrence
      const row = await lockRequest(em, occurrence, authorized.parsed.id)
      if (!row) return notFound()
      const before = coverRequestSnapshot(row)
      await assertDecidable(row, 'withdraw', authorized.parsed.updatedAt)
      const now = new Date()
      row.status = 'withdrawn'
      row.decidedByPersonId = row.requestedByPersonId
      row.decidedAt = now
      row.actingRole = 'coach'
      row.updatedAt = now
      await em.flush()
      return { entity: row, actingRole: 'coach' as const, before, occurrence, applied: null }
    })
    await emitCoverEvent('activities.cover_request.withdrawn', result.entity, ctx.auth?.sub ?? null)
    return result
  },
  buildLog: coverLog('activities.audit.coverRequests.withdraw', 'Withdraw a cover request'),
}

export type SettleCoverCounts = {
  requests: number
  confirmed: number
  expired: number
  superseded: number
  stillOpenNotices: number
  failed: number
}

export type SettleCoverJobResult = {
  tenantId: string
  organizationId: string
  actingRole: ActingRole
  now: string
  counts: SettleCoverCounts
}

type SettleOutcome = {
  kind: 'confirmed' | 'expired' | 'superseded' | 'still_open' | null
  row: CoverRequest | null
  occurrence: Occurrence | null
  applied: AppliedCover | null
}

/** Settles one request in its own transaction (BR-CS4, BR-CS5). */
async function settleOne(
  ctx: CommandRuntimeContext,
  scope: { tenantId: string; organizationId: string },
  request: Pick<CoverRequest, 'id' | 'occurrenceId'>,
  now: Date,
): Promise<SettleOutcome> {
  return inWriteTransaction(ctx, 'activities.cover_requests.settle.one', async (em) => {
    const occurrence = await em.findOne(
      Occurrence,
      { ...scope, id: request.occurrenceId, deletedAt: null },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
    )
    if (!occurrence) {
      // The session is gone (a series edit removed it): nothing holds the request any more.
      const orphan = await em.findOne(
        CoverRequest,
        { ...scope, id: request.id, status: { $in: [...ACTIVE_COVER_STATUSES] } },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      )
      if (!orphan) return { kind: null, row: null, occurrence: null, applied: null }
      orphan.status = 'superseded'
      orphan.decidedAt = now
      orphan.updatedAt = now
      await em.flush()
      return { kind: 'superseded', row: orphan, occurrence: null, applied: null }
    }
    const row = await lockRequest(em, occurrence, request.id)
    const none: SettleOutcome = { kind: null, row, occurrence, applied: null }
    if (!row || !ACTIVE_COVER_STATUSES.includes(row.status)) return none
    const held = occurrence.status === 'planned' && occurrence.coachPersonId === row.requestedByPersonId
    const settlement = coverSettlement(row, occurrence.startAt, now)
    if (!held && (settlement || occurrence.status !== 'planned')) {
      row.status = 'superseded'
      row.decidedAt = now
      row.updatedAt = now
      await em.flush()
      return { ...none, kind: 'superseded' }
    }
    if (settlement === 'confirm') {
      try {
        // The checks run before any write, so a refusal leaves the rows untouched.
        const applied = await confirmRequest(ctx, em, occurrence, row, {
          decidedByPersonId: row.acceptedByPersonId as string,
          actingRole: 'coach',
        })
        return { ...none, kind: 'confirmed', applied }
      } catch (error: unknown) {
        // The acceptor became busy or left the club: the request ends like an open one.
        logger.warn('A cover request could not be confirmed at its deadline; it expires', {
          ...scope,
          coverRequestId: row.id,
          err: error,
        })
      }
    }
    if (settlement) {
      row.status = 'expired'
      row.decidedByPersonId = row.requestedByPersonId
      row.decidedAt = now
      row.actingRole = 'coach'
      row.updatedAt = now
      let applied: AppliedCover | null = null
      if (occurrence.startAt.getTime() > now.getTime()) {
        // BR-CS4: the open request turns into a reported absence, so "needs a coach" and the warning take over.
        const previous = occurrence.coachPersonId as string
        occurrence.coachPersonId = null
        occurrence.updatedAt = now
        const entry = await appendSubstitutionEntry(em, occurrence, {
          kind: 'absence_reported',
          previousCoachPersonId: previous,
          newCoachPersonId: null,
          reason: null,
          decidedByPersonId: row.requestedByPersonId,
          actingRole: 'coach',
        })
        applied = { entryId: entry.id, kind: 'absence_reported', previousCoachPersonId: previous }
      }
      await em.flush()
      return { ...none, kind: 'expired', applied }
    }
    // #1592: the notice only while the requester still holds the session (an event cancellation is caught above).
    if (held && coverStillOpenDue(row, occurrence.startAt, now)) {
      row.coordinatorNotifiedAt = now
      await em.flush()
      return { ...none, kind: 'still_open' }
    }
    return none
  })
}

const settleCommand: CommandHandler<Record<string, unknown>, SettleCoverJobResult> = {
  id: 'activities.cover_requests.settle',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const authorized = await inWriteTransaction(ctx, 'activities.cover_requests.settle.authorize', (em) =>
      authorizeScoped(
        {
          input: settleCoverRequestsSchema,
          resourceKind: 'activities.organization',
          allowedKinds: ['system_job'],
          resolveTarget: (_parsed, _entity, scope) => ({ id: scope.organizationId, ...scope }),
          lock: 'none',
          scopeSource: { job: true },
        },
        rawInput,
        ctx,
        em,
      ),
    )
    const scope = { tenantId: authorized.tenantId, organizationId: authorized.organizationId }
    const now = authorized.parsed.now ? new Date(authorized.parsed.now) : new Date()
    const em = ctx.container.resolve<EntityManager>('em').fork()
    const active = await em.find(
      CoverRequest,
      { ...scope, deletedAt: null, status: { $in: [...ACTIVE_COVER_STATUSES] } },
      { fields: ['id', 'occurrenceId'], orderBy: { createdAt: 'asc', id: 'asc' } },
    )
    const sessions = active.length
      ? await em.find(
          Occurrence,
          { ...scope, id: { $in: [...new Set(active.map((row) => row.occurrenceId))] } },
          { fields: ['id', 'startAt', 'status', 'deletedAt'] },
        )
      : []
    const horizon = coverJobHorizon(now).getTime()
    const byId = new Map(sessions.map((row) => [row.id, row]))
    // Due: the session starts within 24 hours, is no longer planned, or is gone.
    const due = active.filter((row) => {
      const session = byId.get(row.occurrenceId)
      return !session || session.deletedAt || session.status !== 'planned' || session.startAt.getTime() <= horizon
    })
    const counts: SettleCoverCounts = {
      requests: due.length,
      confirmed: 0,
      expired: 0,
      superseded: 0,
      stillOpenNotices: 0,
      failed: 0,
    }
    for (const request of due) {
      try {
        const outcome = await settleOne(ctx, scope, request, now)
        if (outcome.kind === 'superseded') {
          counts.superseded += 1
          continue
        }
        if (!outcome.row || !outcome.occurrence || !outcome.kind) continue
        if (outcome.kind === 'confirmed' && outcome.applied) {
          counts.confirmed += 1
          await emitCoverEvent('activities.cover_request.confirmed', outcome.row, null)
          await emitSubstitution(
            'activities.occurrence.coach_changed',
            outcome.occurrence,
            outcome.applied,
            'coach',
            ctx,
          )
        } else if (outcome.kind === 'expired') {
          counts.expired += 1
          await emitCoverEvent('activities.cover_request.expired', outcome.row, null)
          if (outcome.applied) {
            await emitSubstitution(
              'activities.occurrence.coach_unassigned',
              outcome.occurrence,
              outcome.applied,
              'coach',
              ctx,
            )
          }
        } else {
          counts.stillOpenNotices +=
            (await notifyCoverStillOpen(ctx.container, scope, outcome.row.id)).length > 0 ? 1 : 0
        }
      } catch (error: unknown) {
        counts.failed += 1
        logger.warn('A cover request could not be settled; the next run retries it', {
          ...scope,
          coverRequestId: request.id,
          err: error,
        })
        getTelemetryRuntime()?.reportError(error, {
          module: 'activities',
          code: 'activities.cover_requests.settle.failed',
        })
      }
    }
    logger.info('Cover requests settled', { ...scope, now: now.toISOString(), ...counts })
    return { ...scope, actingRole: authorized.actingRole, now: now.toISOString(), counts }
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('activities.audit.jobs.settleCoverRequests', 'Settle cover requests at their deadline'),
      resourceKind: 'activities.organization',
      resourceId: result.organizationId,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      context: { actingRole: result.actingRole, now: result.now, ...result.counts },
    }
  },
}

registerCommand(openCommand)
registerCommand(acceptCommand)
registerCommand(decisionCommand('confirm'))
registerCommand(decisionCommand('decline'))
registerCommand(withdrawCommand)
registerCommand(settleCommand)
