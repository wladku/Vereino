// `club_core.pilotSeed.lifts` (parent lifts demo of a pilot club, #1686; pilot club seed spec PL-D04, pilot club refresh
// spec PF-D02): on the near away match of a pilot club, an open offer of seats by one fictional family and an open
// request for a seat by another, each with its notice acknowledgement, so the coach's Transport tab shows a car, a
// request and children without a lift. Written through the module's entities, never by a route, with no event and no
// notice: nobody is told. The families' `join_lifts` consent is `people`'s (written before), the switch `club_core`'s,
// the match `activities`' (its session's facts come through `activities.occurrenceFacts`). Ids of other modules'
// records come from the ledger (seed) or the plan (refresh) only.
// - `lifts.demo` (seed): the plan's offer and request on group 1's lifts match;
// - `lifts.refresh_demo` (refresh): the plan's offer and request on the first lifts match the same refresh added.
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { PilotSeedContributor, PilotSeedLedger, PilotSeedScope } from '@/modules/foundation'
import { LiftNoticeAck, LiftOffer, LiftPassenger, LiftRequest } from '../data/entities'
import { LIFTS_NOTICE_VERSION } from '../lib/notice'
import { sessionFacts } from './directory'

const MODULE = 'lifts'

/** The session a demo writes on: its id, group, section and end (the rows' purge snapshot). */
type DemoSession = { id: string; groupId: string; sectionId: string; endAt: Date }

type DemoOffer = {
  key: string
  driverId: string
  seats: number
  pickupPlace: string
  pickupTime: string
  note: string | null
}

type DemoRequest = {
  key: string
  requesterId: string
  passengerIds: readonly string[]
  pickupPlace: string
  message: string | null
}

/** The person's acknowledgement of the current notice; an existing one is adopted (one per person and version). */
async function writeNoticeAck(
  em: EntityManager,
  scope: PilotSeedScope,
  ledger: PilotSeedLedger,
  key: string,
  personId: string,
): Promise<void> {
  const find = { ...scope, personId, noticeVersion: LIFTS_NOTICE_VERSION, deletedAt: null }
  await ledger.ensure(
    em,
    { key, module: MODULE, entity: 'LiftNoticeAck' },
    async () => {
      const ack = em.create(LiftNoticeAck, {
        ...scope,
        personId,
        noticeVersion: LIFTS_NOTICE_VERSION,
        acknowledgedAt: new Date(),
      })
      await em.persist(ack).flush()
      return ack.id
    },
    async () => (await em.findOne(LiftNoticeAck, find))?.id ?? null,
  )
}

/** The open offer of seats to the session (direction `to`); the driver's open one there is adopted. */
async function writeOffer(
  em: EntityManager,
  scope: PilotSeedScope,
  ledger: PilotSeedLedger,
  session: DemoSession,
  offer: DemoOffer,
): Promise<void> {
  await ledger.ensure(
    em,
    { key: offer.key, module: MODULE, entity: 'LiftOffer' },
    async () => {
      const row = em.create(LiftOffer, {
        id: randomUUID(),
        ...scope,
        occurrenceId: session.id,
        groupId: session.groupId,
        sectionId: session.sectionId,
        sessionEndAt: session.endAt,
        direction: 'to',
        driverPersonId: offer.driverId,
        driverKind: 'family',
        seats: offer.seats,
        pickupPlace: offer.pickupPlace,
        pickupTime: offer.pickupTime,
        note: offer.note,
      })
      await em.persist(row).flush()
      return row.id
    },
    async () =>
      (
        await em.findOne(LiftOffer, {
          ...scope,
          occurrenceId: session.id,
          direction: 'to',
          driverPersonId: offer.driverId,
          status: 'open',
          deletedAt: null,
        })
      )?.id ?? null,
  )
}

/** The open request to the session's circle with its passengers; an active request of the first passenger is adopted. */
async function writeRequest(
  em: EntityManager,
  scope: PilotSeedScope,
  ledger: PilotSeedLedger,
  session: DemoSession,
  request: DemoRequest,
): Promise<void> {
  await ledger.ensure(
    em,
    { key: request.key, module: MODULE, entity: 'LiftRequest' },
    async () => {
      const row = em.create(LiftRequest, {
        id: randomUUID(),
        ...scope,
        occurrenceId: session.id,
        groupId: session.groupId,
        sectionId: session.sectionId,
        sessionEndAt: session.endAt,
        direction: 'to',
        requesterPersonId: request.requesterId,
        pickupPlace: request.pickupPlace,
        message: request.message,
        audience: 'circle',
      })
      em.persist(row)
      for (const passengerPersonId of request.passengerIds) {
        em.persist(
          em.create(LiftPassenger, {
            ...scope,
            requestId: row.id,
            passengerPersonId,
            occurrenceId: session.id,
            direction: 'to',
          }),
        )
      }
      await em.flush()
      return row.id
    },
    // One active request or lift per child, session and direction: a child who already has one keeps it.
    async () =>
      (
        await em.findOne(LiftPassenger, {
          ...scope,
          occurrenceId: session.id,
          direction: 'to',
          passengerPersonId: { $in: [...request.passengerIds] },
          active: true,
          deletedAt: null,
        })
      )?.requestId ?? null,
  )
}

/** The session facts of `occurrenceId` through `activities.occurrenceFacts`; null when it is unknown. */
async function demoSession(
  ctx: { scope: PilotSeedScope; container: AwilixContainer },
  em: EntityManager,
  occurrenceId: string | null,
): Promise<DemoSession | null> {
  if (!occurrenceId) return null
  const fact = (await sessionFacts(ctx.container, ctx.scope, [occurrenceId], em)).get(occurrenceId)
  if (!fact) return null
  return { id: fact.id, groupId: fact.groupId, sectionId: fact.sectionId, endAt: new Date(fact.endAt) }
}

export const liftsPilotSeedContributor: PilotSeedContributor = {
  module: MODULE,
  steps: [
    {
      name: 'lifts.demo',
      async apply(em, ctx, plan, ledger) {
        const lifts = plan.lifts
        if (!lifts?.offer || !lifts.request) return
        const session = await demoSession(ctx, em, ledger.idOf(lifts.offer.sessionKey))
        if (!session) return
        for (const ack of lifts.noticeAcks) {
          await writeNoticeAck(em, ctx.scope, ledger, ack.key, ledger.requireId(ack.personKey))
        }
        const { offer, request } = lifts
        await writeOffer(em, ctx.scope, ledger, session, {
          key: offer.key,
          driverId: ledger.requireId(offer.driverKey),
          seats: offer.seats,
          pickupPlace: offer.pickupPlace,
          pickupTime: offer.pickupTime,
          note: offer.note,
        })
        await writeRequest(em, ctx.scope, ledger, session, {
          key: request.key,
          requesterId: ledger.requireId(request.requesterKey),
          passengerIds: request.passengerKeys.map((key) => ledger.requireId(key)),
          pickupPlace: request.pickupPlace,
          message: request.message,
        })
      },
    },
  ],
  refreshSteps: [
    {
      name: 'lifts.refresh_demo',
      async apply(em, ctx, plan, ledger) {
        const demo = plan.liftsDemo
        if (!demo) return
        const occurrenceId = ledger.idOf(`${demo.matchKey}:session`)
        if (!occurrenceId) return
        const session: DemoSession = {
          id: occurrenceId,
          groupId: demo.groupId,
          sectionId: demo.sectionId,
          endAt: new Date(demo.sessionEndAt),
        }
        for (const ack of demo.noticeAcks) await writeNoticeAck(em, ctx.scope, ledger, ack.key, ack.personId)
        await writeOffer(em, ctx.scope, ledger, session, demo.offer)
        await writeRequest(em, ctx.scope, ledger, session, demo.request)
      },
    },
  ],
}
