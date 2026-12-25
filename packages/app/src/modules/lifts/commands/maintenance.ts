// The `lifts` commands outside a member's sheet (parent lifts spec REQ-LF01, REQ-LF02, REQ-LF07, REQ-LF11, REQ-LF06;
// #922): the notice acknowledgement, the phone reveal's audit entry, and the system reactions a job or a subscriber
// runs with the club's trusted scope — lifts switched off, a session cancelled or moved, a consent withdrawn, and the
// daily purge. Each is idempotent: it reads the current state and changes only what is still open.
import type { EntityManager } from '@mikro-orm/postgresql'
import { z } from 'zod'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { authorizeScoped } from '@/modules/foundation'
import { liftsErrors } from '../api/errors'
import { LiftNoticeAck, LiftOffer, LiftPassenger, LiftRequest } from '../data/entities'
import { acknowledgeSchema, personEventSchema, phoneRevealSchema, sessionEventSchema } from '../data/validators'
import { LIFTS_NOTICE_VERSION } from '../lib/notice'
import { purgeCutoff } from '../lib/rules'
import { sessionFacts, type LiftsScope, type OccurrenceFact } from '../services/directory'
import { publishNotices, type LiftNotice } from '../services/notify'
import { ACTIVE, closeWhileDisabled, endAll, endParticipation, enqueueBySession, sidesOf } from '../services/reconcile'
import { authorizeAsSelf, callerPersonIdOf, inWriteTransaction, liftsScope } from './shared'

// --- The notice (REQ-LF11) ---

type AckResult = { scope: LiftsScope; personId: string; version: string; id: string; created: boolean }

const acknowledgeCommand: CommandHandler<Record<string, unknown>, AckResult> = {
  id: 'lifts.notice.acknowledge',
  isUndoable: false,
  async execute(rawInput, ctx) {
    return inWriteTransaction(ctx, 'lifts.notice.acknowledge', async (em) => {
      const scope = await liftsScope(ctx)
      const personId = await callerPersonIdOf(ctx, em)
      if (!personId) return liftsErrors.throw('lifts_session_not_found')
      const { parsed } = await authorizeAsSelf(ctx, em, rawInput, {
        input: acknowledgeSchema,
        resourceKind: 'lifts.notice',
        personId,
      })
      if (parsed.version !== LIFTS_NOTICE_VERSION) return liftsErrors.throw('lifts_notice_outdated')
      const existing = await em.findOne(LiftNoticeAck, { ...scope, personId, noticeVersion: parsed.version })
      if (existing) return { scope, personId, version: parsed.version, id: existing.id, created: false }
      const row = em.create(LiftNoticeAck, {
        ...scope,
        personId,
        noticeVersion: parsed.version,
        acknowledgedAt: new Date(),
      })
      em.persist(row)
      await em.flush()
      return { scope, personId, version: parsed.version, id: row.id, created: true }
    })
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('lifts.audit.notice.acknowledge', 'Acknowledge the lifts notice'),
      resourceKind: 'lifts.notice',
      resourceId: result.id,
      tenantId: result.scope.tenantId,
      organizationId: result.scope.organizationId,
      snapshotAfter: { personId: result.personId, version: result.version },
      context: { actingRole: 'self' },
    }
  },
}

// --- The phone reveal's audit entry (REQ-LF06): ids only, written once per lift and viewer by the read route ---

type RevealResult = { scope: LiftsScope; requestId: string }

const phoneRevealedCommand: CommandHandler<Record<string, unknown>, RevealResult> = {
  id: 'lifts.audit.phone_revealed',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const scope = await liftsScope(ctx)
    const parsed = phoneRevealSchema.parse(rawInput)
    return { scope, requestId: parsed.requestId }
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('lifts.audit.phone_revealed', 'See the phone of the other side of a lift'),
      resourceKind: 'lifts.phone_reveal',
      resourceId: result.requestId,
      tenantId: result.scope.tenantId,
      organizationId: result.scope.organizationId,
      context: { actingRole: 'self' },
    }
  },
}

// --- System reactions (club job, subscribers) ---

const jobSchema = z.object({ now: z.string().optional() }).loose()

async function authorizeJob<TSchema extends z.ZodType>(
  input: TSchema,
  rawInput: unknown,
  ctx: CommandRuntimeContext,
  em: EntityManager,
): Promise<{ scope: LiftsScope; parsed: z.output<TSchema> }> {
  const authorized = await authorizeScoped(
    {
      input,
      resourceKind: 'lifts.organization',
      allowedKinds: ['system_job'],
      resolveTarget: (_parsed, _entity, trusted) => ({ id: trusted.organizationId, ...trusted }),
      lock: 'none',
      scopeSource: { job: true },
    },
    rawInput,
    ctx,
    em,
  )
  return {
    scope: { tenantId: authorized.tenantId, organizationId: authorized.organizationId },
    parsed: authorized.parsed,
  }
}

export type SystemResult = {
  scope: LiftsScope
  label: string
  counts: Record<string, number>
  dispatchIds: string[]
}

function systemCommand<TSchema extends z.ZodType>(spec: {
  id: string
  input: TSchema
  labelKey: string
  fallback: string
  run: (args: {
    ctx: CommandRuntimeContext
    em: EntityManager
    scope: LiftsScope
    parsed: z.output<TSchema>
    now: Date
  }) => Promise<{ counts: Record<string, number>; bySession: Map<string, LiftNotice[]> }>
}): CommandHandler<Record<string, unknown>, SystemResult> {
  return {
    id: spec.id,
    isUndoable: false,
    async execute(rawInput, ctx) {
      const result = await inWriteTransaction(ctx, spec.id, async (em) => {
        const { scope, parsed } = await authorizeJob(spec.input, rawInput, ctx, em)
        const now = (parsed as { now?: string }).now ? new Date((parsed as { now: string }).now) : new Date()
        const { counts, bySession } = await spec.run({ ctx, em, scope, parsed, now })
        await em.flush()
        const dispatchIds = await enqueueBySession(ctx.container, em, scope, bySession)
        return { scope, label: spec.id, counts, dispatchIds }
      })
      await publishNotices(ctx.container, result.scope, result.dispatchIds)
      return result
    },
    async buildLog({ result }) {
      const { translate } = await resolveTranslations()
      return {
        actionLabel: translate(spec.labelKey, spec.fallback),
        resourceKind: 'lifts.organization',
        resourceId: result.scope.organizationId,
        tenantId: result.scope.tenantId,
        organizationId: result.scope.organizationId,
        snapshotAfter: result.counts,
        context: { actingRole: 'system' },
      }
    },
  }
}

const reconcileDisabledCommand = systemCommand({
  id: 'lifts.reconcile_disabled',
  input: jobSchema,
  labelKey: 'lifts.audit.reconcile_disabled',
  fallback: 'Close lifts while they are off',
  run: ({ ctx, em, scope, now }) => closeWhileDisabled(ctx.container, em, scope, now),
})

const purgeCommand = systemCommand({
  id: 'lifts.purge_expired',
  input: jobSchema,
  labelKey: 'lifts.audit.purge_expired',
  fallback: 'Delete the lifts of past sessions',
  async run({ ctx, em, scope, now }) {
    const cutoff = purgeCutoff(now)
    const requestIds = (
      await em.find(LiftRequest, { ...scope, sessionEndAt: { $lt: cutoff } }, { fields: ['id'] })
    ).map((row) => row.id)
    const passengers =
      requestIds.length > 0 ? await em.nativeDelete(LiftPassenger, { ...scope, requestId: { $in: requestIds } }) : 0
    const requests = await em.nativeDelete(LiftRequest, { ...scope, sessionEndAt: { $lt: cutoff } })
    const offers = await em.nativeDelete(LiftOffer, { ...scope, sessionEndAt: { $lt: cutoff } })
    // The daily run also repeats the "lifts off" reconciliation (REQ-LF01).
    const closed = await closeWhileDisabled(ctx.container, em, scope, now)
    return {
      counts: {
        passengers,
        requests,
        offers,
        closedRequests: closed.counts.requests,
        closedOffers: closed.counts.offers,
      },
      bySession: closed.bySession,
    }
  },
})

const sessionCancelledCommand = systemCommand({
  id: 'lifts.session.cancelled',
  input: sessionEventSchema,
  labelKey: 'lifts.audit.session.cancelled',
  fallback: 'Cancel the lifts of a cancelled session',
  async run({ em, scope, parsed, now }) {
    const requests = await em.find(LiftRequest, {
      ...scope,
      occurrenceId: parsed.occurrenceId,
      deletedAt: null,
      status: { $in: ACTIVE },
    })
    const offers = await em.find(LiftOffer, {
      ...scope,
      occurrenceId: parsed.occurrenceId,
      deletedAt: null,
      status: 'open',
    })
    const bySession = await endAll(em, scope, requests, offers, 'cancelled', 'cancelled', 'session_cancelled', now)
    // #1948: a session settled as not held after its end tells nobody that its lifts are cancelled.
    return {
      counts: { requests: requests.length, offers: offers.length },
      bySession: parsed.quiet === true ? new Map<string, LiftNotice[]>() : bySession,
    }
  },
})

const sessionMovedCommand = systemCommand({
  id: 'lifts.session.moved',
  input: sessionEventSchema,
  labelKey: 'lifts.audit.session.moved',
  fallback: 'Ask both sides to confirm the lifts of a moved session',
  async run({ ctx, em, scope, parsed, now }) {
    const session: OccurrenceFact | undefined = (
      await sessionFacts(ctx.container, scope, [parsed.occurrenceId], em)
    ).get(parsed.occurrenceId)
    const endAt = session ? new Date(session.endAt) : null
    const offers = await em.find(LiftOffer, { ...scope, occurrenceId: parsed.occurrenceId, deletedAt: null })
    const requests = await em.find(LiftRequest, { ...scope, occurrenceId: parsed.occurrenceId, deletedAt: null })
    // The purge snapshot follows the session; it is not a driver edit, so the offer version stays.
    if (endAt) {
      for (const table of ['lifts_offers', 'lifts_requests']) {
        await em.execute(
          `update "${table}" set "session_end_at" = ? where "occurrence_id" = ? and "tenant_id" = ? and "organization_id" = ?`,
          [endAt, parsed.occurrenceId, scope.tenantId, scope.organizationId],
        )
      }
    }
    // A new gathering time concerns the lifts to the session only.
    const kinds = parsed.kinds ?? ['time']
    const relevant = (direction: string) => kinds.includes('time') || kinds.includes('place') || direction === 'to'
    const agreed = requests.filter((row) => row.status === 'agreed' && relevant(row.direction))
    const sides = await sidesOf(em, scope, agreed)
    const notices: LiftNotice[] = []
    for (const request of agreed) {
      request.needsConfirmation = true
      request.driverConfirmedAt = null
      request.guardianConfirmedAt = null
      request.updatedAt = now
      notices.push({
        kind: 'session_moved',
        recipients: sides.get(request.id) ?? [],
        sourceId: request.id,
        version: now,
        direction: request.direction,
      })
    }
    return {
      counts: { flagged: agreed.length, offers: offers.length },
      bySession: new Map<string, LiftNotice[]>(notices.length > 0 ? [[parsed.occurrenceId, notices]] : []),
    }
  },
})

const participationEndCommand = systemCommand({
  id: 'lifts.participation.end',
  input: personEventSchema,
  labelKey: 'lifts.audit.participation.end',
  fallback: 'End the lifts of a person who left lifts',
  run: ({ em, scope, parsed, now }) => endParticipation(em, scope, parsed.personId, now),
})

registerCommand(acknowledgeCommand)
registerCommand(phoneRevealedCommand)
registerCommand(reconcileDisabledCommand)
registerCommand(purgeCommand)
registerCommand(sessionCancelledCommand)
registerCommand(sessionMovedCommand)
registerCommand(participationEndCommand)
