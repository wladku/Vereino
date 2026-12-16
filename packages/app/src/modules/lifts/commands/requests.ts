// The request commands of `lifts` (parent lifts spec REQ-LF04, REQ-LF05, REQ-LF07, LF-D04, LF-D09; #922). A guardian
// asks for seats for their wards on the roster (an adult participant for themselves), to one offer or to the circle; a
// lift exists only when the driver accepts a request to their offer or the guardian accepts a driver's proposal. The
// offer row is locked before seats are counted; the check constraint and the partial unique index are the backstop.
// Only the requester or a consenting guardian of a passenger places a child in a car. Not undoable (they notify).
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { z } from 'zod'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { liftsErrors } from '../api/errors'
import { LiftOffer, LiftPassenger, LiftRequest } from '../data/entities'
import { adjustSeatsTaken } from '../data/queries'
import { createRequestSchema, proposeSchema, sendSchema, versionedSchema } from '../data/validators'
import type { LiftsEventId } from '../events'
import { passengersAllowed, type CallerView } from '../lib/circle'
import { blankToNull, seatsFit, transitionAllowed, type Direction, type RequestAction } from '../lib/rules'
import type { LiftNotice } from '../services/notify'
import type { SessionContext } from '../services/session'
import { createOfferRow } from './offer-rows'
import {
  REQUEST_RESOURCE_KIND,
  SELF_ROLE,
  afterCommit,
  authorizeAsSelf,
  checkedWriter,
  freeSeatsOf,
  inWriteTransaction,
  liftsLog,
  lockedOffer,
  lockedRequest,
  notify,
  passengersOf,
  prepareWrite,
  releasePassengers,
  requestSide,
  requestSnapshot,
  sessionFor,
  type LiftsCommandResult,
  type WriteContext,
} from './shared'

/** The drivers with an open offer in a direction, and the session's staff: who hears of an open request (REQ-LF10). */
async function openRequestAudience(
  em: EntityManager,
  write: WriteContext,
  context: SessionContext,
  direction: Direction,
): Promise<string[]> {
  const offers = await em.find(
    LiftOffer,
    { ...write.scope, occurrenceId: context.session.id, direction, status: 'open', deletedAt: null },
    { fields: ['id', 'driverPersonId'] },
  )
  return [...new Set([...context.circle.staff, ...offers.map((offer) => offer.driverPersonId)])]
}

/** An open offer of the session in the direction, row-locked, or 404 `lifts_offer_not_found`. */
async function sessionOffer(
  em: EntityManager,
  write: WriteContext,
  context: SessionContext,
  direction: Direction,
  offerId: string,
): Promise<LiftOffer> {
  const offer = await lockedOffer(em, write.scope, offerId)
  if (!offer || offer.occurrenceId !== context.session.id || offer.direction !== direction) {
    return liftsErrors.throw('lifts_offer_not_found')
  }
  if (offer.status !== 'open') return liftsErrors.throw('lifts_offer_not_found')
  return offer
}

/** 409 `lifts_passenger_taken` when any passenger already has an active request or lift in the direction. */
async function assertPassengersFree(
  em: EntityManager,
  write: WriteContext,
  occurrenceId: string,
  direction: Direction,
  passengerIds: readonly string[],
): Promise<void> {
  const taken = await em.findOne(
    LiftPassenger,
    {
      ...write.scope,
      occurrenceId,
      direction,
      passengerPersonId: { $in: [...passengerIds] },
      active: true,
      deletedAt: null,
    },
    { fields: ['id'] },
  )
  if (taken) return liftsErrors.throw('lifts_passenger_taken')
}

function result(
  write: WriteContext,
  request: LiftRequest,
  before: ReturnType<typeof requestSnapshot> | null,
  dispatchIds: string[],
  event: LiftsEventId,
): LiftsCommandResult {
  return {
    kind: 'request',
    id: request.id,
    status: request.status,
    updatedAt: request.updatedAt.toISOString(),
    scope: write.scope,
    actingRole: SELF_ROLE,
    before,
    after: requestSnapshot(request),
    dispatchIds,
    events: [
      {
        id: event,
        payload: { id: request.id, occurrenceId: request.occurrenceId, direction: request.direction },
      },
    ],
  }
}

const createRequestCommand: CommandHandler<Record<string, unknown>, LiftsCommandResult> = {
  id: 'lifts.requests.create',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const outcome = await inWriteTransaction(ctx, 'lifts.requests.create', async (em) => {
      const write = await prepareWrite(ctx, em)
      const { parsed } = await authorizeAsSelf(ctx, em, rawInput, {
        input: createRequestSchema,
        resourceKind: REQUEST_RESOURCE_KIND,
        personId: write.personId,
      })
      const context = await sessionFor(ctx, write, parsed.occurrenceId, em)
      const view = await checkedWriter(ctx, write, context, em)
      const passengerIds = [...new Set(parsed.passengerPersonIds)]
      if (!passengersAllowed(view, passengerIds)) return liftsErrors.throw('lifts_passenger_not_found')
      let target: LiftOffer | null = null
      if (parsed.targetOfferId) {
        target = await sessionOffer(em, write, context, parsed.direction, parsed.targetOfferId)
        if (target.driverPersonId === write.personId) return liftsErrors.throw('lifts_offer_not_found')
        if (!seatsFit(target.seats, target.seatsTaken, passengerIds.length)) {
          return liftsErrors.throw('lifts_seats_full')
        }
      }
      await assertPassengersFree(em, write, context.session.id, parsed.direction, passengerIds)
      const request = em.create(LiftRequest, {
        id: randomUUID(),
        ...write.scope,
        occurrenceId: context.session.id,
        groupId: context.session.groupId,
        sectionId: context.session.sectionId,
        sessionEndAt: new Date(context.session.endAt),
        direction: parsed.direction,
        requesterPersonId: write.personId,
        targetOfferId: target?.id ?? null,
        pickupPlace: parsed.pickupPlace.trim(),
        message: blankToNull(parsed.message),
        audience: target ? 'offer' : 'circle',
      })
      em.persist(request)
      for (const passengerPersonId of passengerIds) {
        em.persist(
          em.create(LiftPassenger, {
            ...write.scope,
            requestId: request.id,
            passengerPersonId,
            occurrenceId: context.session.id,
            direction: parsed.direction,
          }),
        )
      }
      await em.flush()
      const notices: LiftNotice[] = [
        target
          ? {
              kind: 'request_new',
              recipients: [target.driverPersonId],
              sourceId: request.id,
              version: request.updatedAt,
              direction: request.direction,
            }
          : {
              kind: 'request_open',
              recipients: await openRequestAudience(em, write, context, request.direction),
              sourceId: request.id,
              version: request.updatedAt,
              direction: request.direction,
            },
      ]
      const dispatchIds = await notify(ctx, em, write, context, SELF_ROLE, notices)
      return result(write, request, null, dispatchIds, 'lifts.request.created')
    })
    await afterCommit(ctx, outcome)
    return outcome
  },
  buildLog: async ({ result: outcome }) => ({
    ...(await liftsLog(outcome, 'lifts.audit.requests.create', 'Ask for a seat')),
    // No redo input: the raw input holds a pickup place and a free-text note (#1664).
    replayable: false,
  }),
}

type Step<TParsed> = {
  ctx: CommandRuntimeContext
  em: EntityManager
  write: WriteContext
  context: SessionContext
  view: CallerView
  request: LiftRequest
  passengerIds: string[]
  /** The requester and the consenting guardians of the passengers. */
  side: Set<string>
  parsed: TParsed
}

type StepOutcome = { notices: LiftNotice[]; event: LiftsEventId }

/** Who may act: 404 `lifts_request_not_found` for anyone else (the request reads as unknown to them). */
type Actor<TParsed> = (step: Step<TParsed>) => Promise<boolean>

function requestCommand<TSchema extends z.ZodType<{ id: string; updatedAt: string }>>(spec: {
  id: string
  action: RequestAction
  input: TSchema
  labelKey: string
  fallback: string
  mayAct: Actor<z.output<TSchema>>
  apply: (step: Step<z.output<TSchema>>) => Promise<StepOutcome>
}): CommandHandler<Record<string, unknown>, LiftsCommandResult> {
  return {
    id: spec.id,
    isUndoable: false,
    async execute(rawInput, ctx) {
      const outcome = await inWriteTransaction(ctx, spec.id, async (em) => {
        const write = await prepareWrite(ctx, em)
        const { parsed, entity } = await authorizeAsSelf<TSchema, LiftRequest>(ctx, em, rawInput, {
          input: spec.input,
          resourceKind: REQUEST_RESOURCE_KIND,
          personId: write.personId,
          loadTarget: async (input, txEm) => {
            const row = await lockedRequest(txEm, write.scope, input.id)
            return row ?? (await liftsErrors.throw('lifts_request_not_found'))
          },
          expectedUpdatedAt: (input) => input.updatedAt,
        })
        const request = entity as LiftRequest
        const context = await sessionFor(ctx, write, request.occurrenceId, em)
        const view = await checkedWriter(ctx, write, context, em)
        const passengerIds = (await passengersOf(em, write.scope, request.id)).map((row) => row.passengerPersonId)
        const step: Step<z.output<TSchema>> = {
          ctx,
          em,
          write,
          context,
          view,
          request,
          passengerIds,
          side: requestSide(context, request, passengerIds),
          parsed,
        }
        if (!(await spec.mayAct(step))) return liftsErrors.throw('lifts_request_not_found')
        if (!transitionAllowed(spec.action, request.status, request.audience)) {
          return liftsErrors.throw('lifts_invalid_transition')
        }
        const before = requestSnapshot(request)
        const { notices, event } = await spec.apply(step)
        request.updatedAt = write.now
        request.decidedAt = write.now
        request.decidedByPersonId = write.personId
        await em.flush()
        const dispatchIds = await notify(ctx, em, write, context, SELF_ROLE, notices)
        return result(write, request, before, dispatchIds, event)
      })
      await afterCommit(ctx, outcome)
      return outcome
    },
    buildLog: async ({ result: outcome }) => ({
      ...(await liftsLog(outcome, spec.labelKey, spec.fallback)),
      // No redo input: the raw input may hold a pickup place and a free-text message (#1664).
      replayable: false,
    }),
  }
}

const inSide: Actor<unknown> = (step) => Promise.resolve(step.side.has(step.write.personId))

async function driverOf(step: Step<unknown>, offerId: string | null | undefined): Promise<boolean> {
  if (!offerId) return false
  const offer = await step.em.findOne(LiftOffer, { id: offerId, ...step.write.scope }, { fields: ['driverPersonId'] })
  return offer?.driverPersonId === step.write.personId
}

function notice(step: Step<unknown>, kind: LiftNotice['kind'], recipients: Iterable<string>): LiftNotice {
  return {
    kind,
    recipients: [...recipients],
    sourceId: step.request.id,
    version: step.write.now,
    direction: step.request.direction,
  }
}

/** Agrees the lift on `offerId`: locks the offer, checks the seats, takes them (LF-D04). */
async function agree(step: Step<unknown>, offerId: string): Promise<LiftOffer> {
  const offer = await lockedOffer(step.em, step.write.scope, offerId)
  if (!offer || offer.status !== 'open') return liftsErrors.throw('lifts_invalid_transition')
  if (!seatsFit(offer.seats, offer.seatsTaken, step.passengerIds.length)) return liftsErrors.throw('lifts_seats_full')
  await adjustSeatsTaken(step.em, step.write.scope, offer.id, step.passengerIds.length)
  step.request.status = 'agreed'
  step.request.offerId = offer.id
  step.request.needsConfirmation = false
  step.request.driverConfirmedAt = null
  step.request.guardianConfirmedAt = null
  return offer
}

const acceptCommand = requestCommand({
  id: 'lifts.requests.accept',
  action: 'accept',
  input: versionedSchema,
  labelKey: 'lifts.audit.requests.accept',
  fallback: 'Accept a lift request',
  mayAct: (step) => driverOf(step, step.request.targetOfferId),
  async apply(step) {
    await agree(step, step.request.targetOfferId as string)
    return { notices: [notice(step, 'agreed', step.side)], event: 'lifts.lift.agreed' }
  },
})

const declineCommand = requestCommand({
  id: 'lifts.requests.decline',
  action: 'decline',
  input: versionedSchema,
  labelKey: 'lifts.audit.requests.decline',
  fallback: 'Decline a lift request',
  mayAct: (step) => driverOf(step, step.request.targetOfferId),
  apply(step) {
    // LF-D09: back to the guardian, who chooses another driver, everyone, or withdrawal.
    step.request.audience = 'returned'
    step.request.targetOfferId = null
    return Promise.resolve({ notices: [notice(step, 'declined', step.side)], event: 'lifts.request.declined' })
  },
})

const proposeCommand = requestCommand({
  id: 'lifts.requests.propose',
  action: 'propose',
  input: proposeSchema,
  labelKey: 'lifts.audit.requests.propose',
  fallback: 'Propose a lift',
  mayAct: (step) => Promise.resolve(!step.side.has(step.write.personId)),
  async apply(step) {
    const { em, write, context, request } = step
    let offer: LiftOffer
    if (step.parsed.offerId) {
      offer = await sessionOffer(em, write, context, request.direction, step.parsed.offerId)
      if (offer.driverPersonId !== write.personId) return liftsErrors.throw('lifts_offer_not_found')
    } else if (step.parsed.newOffer) {
      // Q-LF06: a driver without an offer in the direction creates it in the same step.
      offer = await createOfferRow(em, write, context, step.view, request.direction, step.parsed.newOffer, null)
      await em.flush()
    } else {
      return liftsErrors.throw('lifts_offer_not_found')
    }
    if (!seatsFit(offer.seats, offer.seatsTaken, step.passengerIds.length)) return liftsErrors.throw('lifts_seats_full')
    request.status = 'proposed'
    request.proposedOfferId = offer.id
    return { notices: [notice(step, 'proposed', step.side)], event: 'lifts.request.proposed' }
  },
})

async function proposingDriver(step: Step<unknown>): Promise<string[]> {
  if (!step.request.proposedOfferId) return []
  const offer = await step.em.findOne(
    LiftOffer,
    { id: step.request.proposedOfferId, ...step.write.scope },
    { fields: ['driverPersonId'] },
  )
  return offer ? [offer.driverPersonId] : []
}

const acceptProposalCommand = requestCommand({
  id: 'lifts.requests.accept_proposal',
  action: 'acceptProposal',
  input: versionedSchema,
  labelKey: 'lifts.audit.requests.accept_proposal',
  fallback: 'Accept a proposed lift',
  mayAct: inSide,
  async apply(step) {
    const driver = await proposingDriver(step)
    await agree(step, step.request.proposedOfferId as string)
    step.request.proposedOfferId = null
    return { notices: [notice(step, 'agreed', driver)], event: 'lifts.lift.agreed' }
  },
})

const declineProposalCommand = requestCommand({
  id: 'lifts.requests.decline_proposal',
  action: 'declineProposal',
  input: versionedSchema,
  labelKey: 'lifts.audit.requests.decline_proposal',
  fallback: 'Decline a proposed lift',
  mayAct: inSide,
  async apply(step) {
    const driver = await proposingDriver(step)
    step.request.status = 'open'
    step.request.audience = 'circle'
    step.request.proposedOfferId = null
    return { notices: [notice(step, 'proposal_declined', driver)], event: 'lifts.proposal.declined' }
  },
})

/** The driver who would hear of a change to the request: the agreed, addressed or proposing one. */
async function driverAudience(step: Step<unknown>): Promise<string[]> {
  const offerId = step.request.offerId ?? step.request.targetOfferId ?? step.request.proposedOfferId
  if (!offerId) return []
  const offer = await step.em.findOne(LiftOffer, { id: offerId, ...step.write.scope }, { fields: ['driverPersonId'] })
  return offer ? [offer.driverPersonId] : []
}

const withdrawCommand = requestCommand({
  id: 'lifts.requests.withdraw',
  action: 'withdraw',
  input: versionedSchema,
  labelKey: 'lifts.audit.requests.withdraw',
  fallback: 'Withdraw a lift request',
  mayAct: inSide,
  async apply(step) {
    const drivers = await driverAudience(step)
    await freeSeatsOf(step.em, step.write.scope, step.request, step.passengerIds.length)
    step.request.status = 'withdrawn'
    await releasePassengers(step.em, step.write.scope, step.request.id)
    return { notices: [notice(step, 'withdrawn', drivers)], event: 'lifts.request.withdrawn' }
  },
})

const endCommand = requestCommand({
  id: 'lifts.lifts.end',
  action: 'end',
  input: versionedSchema,
  labelKey: 'lifts.audit.lifts.end',
  fallback: 'End an agreed lift',
  mayAct: async (step) => step.side.has(step.write.personId) || (await driverOf(step, step.request.offerId)),
  async apply(step) {
    const isDriver = await driverOf(step, step.request.offerId)
    const drivers = await driverAudience(step)
    await freeSeatsOf(step.em, step.write.scope, step.request, step.passengerIds.length)
    if (isDriver) {
      // The driver drops the passengers: the request goes back to its guardian (LF-D09).
      step.request.status = 'open'
      step.request.audience = 'returned'
      step.request.offerId = null
      step.request.targetOfferId = null
      step.request.needsConfirmation = false
      return { notices: [notice(step, 'returned', step.side)], event: 'lifts.lift.ended' }
    }
    step.request.status = 'withdrawn'
    await releasePassengers(step.em, step.write.scope, step.request.id)
    return { notices: [notice(step, 'ended', drivers)], event: 'lifts.lift.ended' }
  },
})

const confirmCommand = requestCommand({
  id: 'lifts.lifts.confirm',
  action: 'confirm',
  input: versionedSchema,
  labelKey: 'lifts.audit.lifts.confirm',
  fallback: 'Confirm a changed lift',
  mayAct: async (step) => step.side.has(step.write.personId) || (await driverOf(step, step.request.offerId)),
  async apply(step) {
    const { request, write } = step
    if (!request.needsConfirmation) return liftsErrors.throw('lifts_invalid_transition')
    const isDriver = await driverOf(step, request.offerId)
    const drivers = await driverAudience(step)
    if (isDriver) request.driverConfirmedAt = write.now
    if (step.side.has(write.personId)) request.guardianConfirmedAt = write.now
    if (request.driverConfirmedAt && request.guardianConfirmedAt) request.needsConfirmation = false
    const others = isDriver ? step.side : drivers
    return { notices: [notice(step, 'confirmed', others)], event: 'lifts.lift.confirmed' }
  },
})

const sendCommand = requestCommand({
  id: 'lifts.requests.send',
  action: 'send',
  input: sendSchema,
  labelKey: 'lifts.audit.requests.send',
  fallback: 'Send a returned lift request again',
  mayAct: inSide,
  async apply(step) {
    const { em, write, context, request } = step
    if (step.parsed.targetOfferId) {
      const offer = await sessionOffer(em, write, context, request.direction, step.parsed.targetOfferId)
      if (step.side.has(offer.driverPersonId)) return liftsErrors.throw('lifts_offer_not_found')
      if (!seatsFit(offer.seats, offer.seatsTaken, step.passengerIds.length)) {
        return liftsErrors.throw('lifts_seats_full')
      }
      request.audience = 'offer'
      request.targetOfferId = offer.id
      return { notices: [notice(step, 'request_new', [offer.driverPersonId])], event: 'lifts.request.sent' }
    }
    request.audience = 'circle'
    request.targetOfferId = null
    const audience = await openRequestAudience(em, write, context, request.direction)
    return { notices: [notice(step, 'request_open', audience)], event: 'lifts.request.sent' }
  },
})

registerCommand(createRequestCommand)
registerCommand(acceptCommand)
registerCommand(declineCommand)
registerCommand(proposeCommand)
registerCommand(acceptProposalCommand)
registerCommand(declineProposalCommand)
registerCommand(withdrawCommand)
registerCommand(endCommand)
registerCommand(confirmCommand)
registerCommand(sendCommand)
