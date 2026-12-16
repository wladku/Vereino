// The offer commands of `lifts` (parent lifts spec REQ-LF03, LF-D03, LF-D04; #922): a driver — a consenting member of
// the circle or a staff member of the session — offers 1–8 seats per direction ("both" creates two offers), edits them
// (seats never below the seats taken; a new place or time asks each agreed guardian to confirm) and withdraws them
// (agreed and addressed requests return to their guardian, LF-D09). Not undoable: they notify other families.
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler } from '@open-mercato/shared/lib/commands'
import { liftsErrors } from '../api/errors'
import { LiftRequest, type LiftOffer } from '../data/entities'
import { createOfferSchema, updateOfferSchema, versionedSchema } from '../data/validators'
import { blankToNull, offerDirections, seatsProblem } from '../lib/rules'
import type { LiftNotice } from '../services/notify'
import { assertPickupTime, createOfferRow, returnRequestsOf } from './offer-rows'
import {
  OFFER_RESOURCE_KIND,
  SELF_ROLE,
  afterCommit,
  authorizeAsSelf,
  checkedWriter,
  inWriteTransaction,
  liftsLog,
  lockedOffer,
  notify,
  offerSnapshot,
  prepareWrite,
  sessionFor,
  type LiftsCommandResult,
  type WriteContext,
} from './shared'

const createOfferCommand: CommandHandler<Record<string, unknown>, LiftsCommandResult> = {
  id: 'lifts.offers.create',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'lifts.offers.create', async (em) => {
      const write = await prepareWrite(ctx, em)
      const { parsed } = await authorizeAsSelf(ctx, em, rawInput, {
        input: createOfferSchema,
        resourceKind: OFFER_RESOURCE_KIND,
        personId: write.personId,
      })
      const context = await sessionFor(ctx, write, parsed.occurrenceId, em)
      const view = await checkedWriter(ctx, write, context, em)
      const directions = offerDirections(parsed.direction)
      const pairId = directions.length > 1 ? randomUUID() : null
      const offers: LiftOffer[] = []
      for (const direction of directions) {
        const back = pairId !== null && direction === 'from'
        const fields = back
          ? {
              ...parsed,
              pickupPlace: parsed.returnPickupPlace ?? parsed.pickupPlace,
              pickupTime: parsed.returnPickupTime ?? parsed.pickupTime,
            }
          : parsed
        offers.push(await createOfferRow(em, write, context, view, direction, fields, pairId))
      }
      await em.flush()
      const first = offers[0]
      return {
        kind: 'offer' as const,
        id: first.id,
        ids: offers.map((offer) => offer.id),
        status: first.status,
        updatedAt: first.updatedAt.toISOString(),
        scope: write.scope,
        actingRole: SELF_ROLE,
        before: null,
        after: { offers: offers.map(offerSnapshot) },
        dispatchIds: [],
        events: offers.map((offer) => ({
          id: 'lifts.offer.created' as const,
          payload: { id: offer.id, occurrenceId: offer.occurrenceId, direction: offer.direction },
        })),
      }
    })
    await afterCommit(ctx, result)
    return result
  },
  buildLog: async ({ result }) => ({
    ...(await liftsLog(result, 'lifts.audit.offers.create', 'Offer seats')),
    // No redo input: the raw input holds a pickup place and a free-text note (#1664).
    replayable: false,
  }),
}

/** The caller's own offer, row-locked; another driver's offer reads as unknown. */
async function ownOffer(em: EntityManager, write: WriteContext, id: string): Promise<LiftOffer | null> {
  const offer = await lockedOffer(em, write.scope, id)
  return offer && offer.driverPersonId === write.personId ? offer : null
}

const updateOfferCommand: CommandHandler<Record<string, unknown>, LiftsCommandResult> = {
  id: 'lifts.offers.update',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'lifts.offers.update', async (em) => {
      const write = await prepareWrite(ctx, em)
      const { parsed, entity } = await authorizeAsSelf<typeof updateOfferSchema, LiftOffer>(ctx, em, rawInput, {
        input: updateOfferSchema,
        resourceKind: OFFER_RESOURCE_KIND,
        personId: write.personId,
        loadTarget: (input, txEm) => ownOffer(txEm, write, input.id),
        expectedUpdatedAt: (input) => input.updatedAt,
      })
      const offer = entity as LiftOffer
      const context = await sessionFor(ctx, write, offer.occurrenceId, em)
      await checkedWriter(ctx, write, context, em)
      if (offer.status !== 'open') return liftsErrors.throw('lifts_invalid_transition')
      const before = offerSnapshot(offer)
      if (parsed.seats !== undefined) {
        if (seatsProblem(parsed.seats, offer.seatsTaken)) return liftsErrors.throw('lifts_seats_below_taken')
        offer.seats = parsed.seats
      }
      const placeChanged = parsed.pickupPlace !== undefined && parsed.pickupPlace.trim() !== offer.pickupPlace
      const timeChanged = parsed.pickupTime !== undefined && parsed.pickupTime !== offer.pickupTime
      if (parsed.pickupTime !== undefined) {
        await assertPickupTime(context, offer.direction, parsed.pickupTime)
        offer.pickupTime = parsed.pickupTime
      }
      if (parsed.pickupPlace !== undefined) offer.pickupPlace = parsed.pickupPlace.trim()
      if (parsed.note !== undefined) offer.note = blankToNull(parsed.note)
      offer.updatedAt = write.now
      const notices: LiftNotice[] = []
      if (placeChanged || timeChanged) {
        // No child rides at a place or time the guardian did not accept: each agreed lift asks the guardian again.
        const lifts = await em.find(LiftRequest, {
          ...write.scope,
          offerId: offer.id,
          status: 'agreed',
          deletedAt: null,
        })
        for (const lift of lifts) {
          lift.needsConfirmation = true
          lift.driverConfirmedAt = write.now
          lift.guardianConfirmedAt = null
          lift.updatedAt = write.now
          notices.push({
            kind: 'changed',
            recipients: [lift.requesterPersonId],
            sourceId: lift.id,
            version: write.now,
            direction: lift.direction,
          })
        }
      }
      await em.flush()
      const dispatchIds = await notify(ctx, em, write, context, SELF_ROLE, notices)
      return {
        kind: 'offer' as const,
        id: offer.id,
        status: offer.status,
        updatedAt: offer.updatedAt.toISOString(),
        scope: write.scope,
        actingRole: SELF_ROLE,
        before,
        after: offerSnapshot(offer),
        dispatchIds,
        events: [
          {
            id: 'lifts.offer.updated' as const,
            payload: { id: offer.id, occurrenceId: offer.occurrenceId, direction: offer.direction },
          },
        ],
      }
    })
    await afterCommit(ctx, result)
    return result
  },
  buildLog: async ({ result }) => ({
    ...(await liftsLog(result, 'lifts.audit.offers.update', 'Edit offered seats')),
    // No redo input: the raw input holds a pickup place and a free-text note (#1664).
    replayable: false,
  }),
}

const withdrawOfferCommand: CommandHandler<Record<string, unknown>, LiftsCommandResult> = {
  id: 'lifts.offers.withdraw',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'lifts.offers.withdraw', async (em) => {
      const write = await prepareWrite(ctx, em)
      const { entity } = await authorizeAsSelf<typeof versionedSchema, LiftOffer>(ctx, em, rawInput, {
        input: versionedSchema,
        resourceKind: OFFER_RESOURCE_KIND,
        personId: write.personId,
        loadTarget: (input, txEm) => ownOffer(txEm, write, input.id),
        expectedUpdatedAt: (input) => input.updatedAt,
      })
      const offer = entity as LiftOffer
      const context = await sessionFor(ctx, write, offer.occurrenceId, em)
      await checkedWriter(ctx, write, context, em)
      if (offer.status !== 'open') return liftsErrors.throw('lifts_invalid_transition')
      const before = offerSnapshot(offer)
      const notices = await returnRequestsOf(em, write.scope, offer, write.now)
      offer.status = 'withdrawn'
      offer.seatsTaken = 0
      offer.updatedAt = write.now
      await em.flush()
      const dispatchIds = await notify(ctx, em, write, context, SELF_ROLE, notices)
      return {
        kind: 'offer' as const,
        id: offer.id,
        status: offer.status,
        updatedAt: offer.updatedAt.toISOString(),
        scope: write.scope,
        actingRole: SELF_ROLE,
        before,
        after: offerSnapshot(offer),
        dispatchIds,
        events: [
          {
            id: 'lifts.offer.withdrawn' as const,
            payload: { id: offer.id, occurrenceId: offer.occurrenceId, direction: offer.direction },
          },
        ],
      }
    })
    await afterCommit(ctx, result)
    return result
  },
  buildLog: ({ result }) => liftsLog(result, 'lifts.audit.offers.withdraw', 'Withdraw offered seats'),
}

registerCommand(createOfferCommand)
registerCommand(updateOfferCommand)
registerCommand(withdrawOfferCommand)
