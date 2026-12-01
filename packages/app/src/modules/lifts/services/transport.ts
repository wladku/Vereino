// The staff reads of `lifts` (parent lifts spec M-P5, REQ-LF14, REQ-LF15; #923): the Transport tab of one session and
// the "Without a lift" counts of many. Read by the session's coach or assistant (`coach` grant of its group or the
// session), the section coordinator (`coordinator` grant) and the club administrator; any other session reads as
// unknown (404) or is left out of the counts. Names only — a child as "Anna K.", the driver and the requester by name —
// and no phone, pickup place, note or message: the coordinator is not in the session's circle.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { grantContaining, type GrantKind, type Scope } from '@vereino/core'
import { liftsErrors } from '../api/errors'
import { LiftOffer, LiftPassenger, LiftRequest } from '../data/entities'
import { displayName, sessionOpen, shortName, type Direction } from '../lib/rules'
import { transportOf, withoutLiftCount, type TransportFacts, type WithoutLiftCount } from '../lib/transport'
import {
  attendanceAnswers,
  findPersons,
  rosterOn,
  sessionFacts,
  sessionParticipants,
  type AttendanceAnswers,
  type LiftsScope,
  type OccurrenceFact,
} from './directory'

/** The grants that read a session's transport, least privileged first. */
const TRANSPORT_KINDS: readonly GrantKind[] = ['coach', 'coordinator', 'club_admin']

/** Whether the caller's grants cover the session (its group or the session itself, its section, or the club). */
export function coversSession(grants: Scope, scope: LiftsScope, session: OccurrenceFact): boolean {
  return (
    grantContaining(grants, TRANSPORT_KINDS, {
      id: session.id,
      tenantId: scope.tenantId,
      organizationId: scope.organizationId,
      groupId: session.groupId,
      occurrenceId: session.id,
      sectionId: session.sectionId,
    }) !== null
  )
}

/** The offers, requests and passengers of the sessions, without their free text. */
async function factsOf(
  em: EntityManager,
  scope: LiftsScope,
  occurrenceIds: readonly string[],
): Promise<Map<string, Omit<TransportFacts, 'present'>>> {
  const offers = await em.find(
    LiftOffer,
    { ...scope, occurrenceId: { $in: [...occurrenceIds] }, deletedAt: null },
    {
      fields: [
        'id',
        'occurrenceId',
        'direction',
        'driverPersonId',
        'driverKind',
        'seats',
        'seatsTaken',
        'pickupTime',
        'status',
      ],
      orderBy: { createdAt: 'asc', id: 'asc' },
    },
  )
  const requests = await em.find(
    LiftRequest,
    { ...scope, occurrenceId: { $in: [...occurrenceIds] }, deletedAt: null },
    {
      fields: [
        'id',
        'occurrenceId',
        'direction',
        'requesterPersonId',
        'status',
        'audience',
        'offerId',
        'needsConfirmation',
      ],
      orderBy: { createdAt: 'asc', id: 'asc' },
    },
  )
  const passengerRows =
    requests.length > 0
      ? await em.find(
          LiftPassenger,
          { ...scope, requestId: { $in: requests.map((row) => row.id) }, deletedAt: null },
          { fields: ['requestId', 'passengerPersonId'], orderBy: { createdAt: 'asc', id: 'asc' } },
        )
      : []
  const passengers = new Map<string, string[]>()
  for (const row of passengerRows) {
    passengers.set(row.requestId, [...(passengers.get(row.requestId) ?? []), row.passengerPersonId])
  }
  const result = new Map<string, Omit<TransportFacts, 'present'>>()
  for (const id of occurrenceIds) {
    result.set(id, {
      offers: offers
        .filter((row) => row.occurrenceId === id)
        .map((row) => ({
          id: row.id,
          direction: row.direction,
          driverPersonId: row.driverPersonId,
          driverKind: row.driverKind,
          seats: row.seats,
          seatsTaken: row.seatsTaken,
          pickupTime: row.pickupTime,
          status: row.status,
        })),
      requests: requests
        .filter((row) => row.occurrenceId === id)
        .map((row) => ({
          id: row.id,
          direction: row.direction,
          requesterPersonId: row.requesterPersonId,
          status: row.status,
          audience: row.audience,
          offerId: row.offerId ?? null,
          needsConfirmation: row.needsConfirmation,
        })),
      passengers,
    })
  }
  return result
}

/**
 * Who counts as present on each session and who has not answered yet (#974): its participants on the roster (narrowed
 * by `lifts.calledUp`).
 */
async function answersOf(
  container: AwilixContainer,
  scope: LiftsScope,
  sessions: readonly OccurrenceFact[],
  em: EntityManager,
): Promise<Map<string, AttendanceAnswers>> {
  const participants: { occurrenceId: string; participantIds: string[] }[] = []
  for (const session of sessions) {
    const roster = await rosterOn(container, scope, session.groupId, session.occurrenceDate, em)
    participants.push({
      occurrenceId: session.id,
      participantIds: await sessionParticipants(container, scope, session, roster),
    })
  }
  return attendanceAnswers(container, scope, participants, em)
}

const NO_ANSWERS: AttendanceAnswers = { present: new Set<string>(), unanswered: new Set<string>() }

export type TransportCarView = {
  offerId: string
  driverName: string
  driverKind: string
  seats: number
  freeSeats: number
  pickupTime: string
  passengers: { name: string; needsConfirmation: boolean }[]
}

export type TransportView = {
  session: { id: string; startAt: string; closed: boolean; cancelled: boolean }
  /**
   * #974: how many children count as present and the children who have not answered a session that needs a
   * confirmation (as "Anna K."), so the tab never reads "every present child has a lift" while nobody confirmed.
   */
  attendance: { present: number; unanswered: string[] }
  directions: Record<
    Direction,
    {
      cars: TransportCarView[]
      withoutLift: string[]
      openRequests: { requestId: string; requesterName: string; passengers: string[]; status: string }[]
    }
  >
}

/** M-P5: the transport of one session; 404 for an unknown session or one the caller's grants do not cover. */
export async function readTransport(
  container: AwilixContainer,
  scope: LiftsScope,
  grants: Scope,
  occurrenceId: string,
  now: Date = new Date(),
): Promise<TransportView> {
  const em = container.resolve<EntityManager>('em').fork()
  const session = (await sessionFacts(container, scope, [occurrenceId], em)).get(occurrenceId)
  if (!session || !coversSession(grants, scope, session)) return liftsErrors.throw('lifts_session_not_found')
  const facts = (await factsOf(em, scope, [session.id])).get(session.id) as Omit<TransportFacts, 'present'>
  const { present, unanswered } = (await answersOf(container, scope, [session], em)).get(session.id) ?? NO_ANSWERS
  const directions = transportOf({ ...facts, present })
  const ids = new Set<string>([...present, ...unanswered])
  for (const direction of Object.values(directions)) {
    for (const car of direction.cars) {
      ids.add(car.driverPersonId)
      for (const lift of car.lifts) for (const id of lift.passengerIds) ids.add(id)
    }
    for (const request of direction.openRequests) {
      ids.add(request.requesterPersonId)
      for (const id of request.passengerIds) ids.add(id)
    }
  }
  const persons = await findPersons(container, scope, [...ids], em)
  const full = (id: string) => {
    const person = persons.get(id)
    return person ? displayName(person.firstName, person.lastName) : '—'
  }
  const short = (id: string) => {
    const person = persons.get(id)
    return person ? shortName(person.firstName, person.lastName) : '—'
  }
  const view = (direction: Direction): TransportView['directions'][Direction] => ({
    cars: directions[direction].cars.map((car) => ({
      offerId: car.offerId,
      driverName: full(car.driverPersonId),
      driverKind: car.driverKind,
      seats: car.seats,
      freeSeats: car.freeSeats,
      pickupTime: car.pickupTime,
      passengers: car.lifts.flatMap((lift) =>
        lift.passengerIds.map((id) => ({ name: short(id), needsConfirmation: lift.needsConfirmation })),
      ),
    })),
    withoutLift: directions[direction].withoutLift.map(short).sort((a, b) => a.localeCompare(b)),
    openRequests: directions[direction].openRequests.map((request) => ({
      requestId: request.requestId,
      requesterName: full(request.requesterPersonId),
      passengers: request.passengerIds.map(short),
      status: request.status,
    })),
  })
  return {
    session: {
      id: session.id,
      startAt: session.startAt,
      closed: !sessionOpen(session, now),
      cancelled: session.status === 'cancelled',
    },
    attendance: {
      present: present.size,
      unanswered: [...unanswered].map(short).sort((a, b) => a.localeCompare(b)),
    },
    directions: { to: view('to'), from: view('from') },
  }
}

export type TransportCountItem = {
  occurrenceId: string
  withoutLift: WithoutLiftCount
  /** #974: the participants who have not answered a session that needs a confirmation. */
  unanswered: number
}

/**
 * REQ-LF15: the "Without a lift" counts of the upcoming sessions among `occurrenceIds` (planned, not ended); a session
 * that is unknown, of another club, outside the caller's grants, cancelled or over is left out.
 */
export async function readTransportCounts(
  container: AwilixContainer,
  scope: LiftsScope,
  grants: Scope,
  occurrenceIds: readonly string[],
  now: Date = new Date(),
): Promise<TransportCountItem[]> {
  const em = container.resolve<EntityManager>('em').fork()
  const sessions = [...(await sessionFacts(container, scope, occurrenceIds, em)).values()]
    .filter((session) => session.status === 'planned' && Date.parse(session.endAt) > now.getTime())
    .filter((session) => coversSession(grants, scope, session))
    .sort((a, b) => a.startAt.localeCompare(b.startAt) || a.id.localeCompare(b.id))
  if (sessions.length === 0) return []
  const facts = await factsOf(
    em,
    scope,
    sessions.map((session) => session.id),
  )
  const answers = await answersOf(container, scope, sessions, em)
  return sessions.map((session) => {
    const { present, unanswered } = answers.get(session.id) ?? NO_ANSWERS
    return {
      occurrenceId: session.id,
      withoutLift: withoutLiftCount({ ...(facts.get(session.id) as Omit<TransportFacts, 'present'>), present }),
      unanswered: unanswered.size,
    }
  })
}
