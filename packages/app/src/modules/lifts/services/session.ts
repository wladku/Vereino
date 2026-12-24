// The lifts facts of one session (parent lifts spec LF-D02, REQ-LF06; #922): the session, its circle composed from the
// roster, the guardianships, the staff and the consents, and the club's zone. Read per request, never stored.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { countsAsMinorOn, type CalendarDate } from '@vereino/core'
import { liftsErrors } from '../api/errors'
import { LiftOffer, LiftPassenger, LiftRequest } from '../data/entities'
import { callerView, composeCircle, keepLiftParties, type CallerView, type Circle } from '../lib/circle'
import { ACTIVE_REQUEST_STATUSES } from '../lib/rules'
import {
  clubDate,
  clubLiftsSettings,
  personDirectory,
  rosterOn,
  sessionFacts,
  sessionParticipants,
  type LiftsScope,
  type OccurrenceFact,
} from './directory'

export type SessionContext = {
  session: OccurrenceFact
  circle: Circle
  timeZone: string
  /** The club's date now. */
  today: CalendarDate
}

/** 404 `lifts_disabled` while the club has lifts off (REQ-LF01); the zone otherwise. */
export async function assertLiftsOn(
  container: AwilixContainer,
  scope: LiftsScope,
  em?: EntityManager,
): Promise<string> {
  const settings = await clubLiftsSettings(container, scope, em)
  if (!settings.enabled) return liftsErrors.throw('lifts_disabled')
  return settings.timeZone
}

/** A person is a minor on `today` unless known to be 18: an unknown birth date fails closed (#1237). */
export function isMinorOn(birthDate: string | null | undefined, today: CalendarDate): boolean {
  return countsAsMinorOn(birthDate, today)
}

/** The session and its circle; null for an unknown session (or one of another club). */
export async function loadSession(
  container: AwilixContainer,
  scope: LiftsScope,
  occurrenceId: string,
  timeZone: string,
  em?: EntityManager,
  now: Date = new Date(),
): Promise<SessionContext | null> {
  const session = (await sessionFacts(container, scope, [occurrenceId], em)).get(occurrenceId)
  if (!session) return null
  const directory = personDirectory(container)
  const roster = await rosterOn(container, scope, session.groupId, session.occurrenceDate, em)
  const narrowedIds = await sessionParticipants(container, scope, session, roster)
  const participantIds = await keepingLiftParties(container, scope, session, roster, narrowedIds, em)
  const staff = new Set(
    roster.filter((entry) => entry.role === 'coach' || entry.role === 'assistant').map((entry) => entry.personId),
  )
  if (session.coachPersonId) staff.add(session.coachPersonId)
  const persons = await directory.findPersons(scope, participantIds, em)
  const participants = participantIds
    .filter((id) => persons.has(id))
    .map((id) => ({ personId: id, adult: !isMinorOn(persons.get(id)?.birthDate, session.occurrenceDate) }))
  const minors = participants.filter((entry) => !entry.adult).map((entry) => entry.personId)
  const guardiansOf = await directory.activeGuardians(scope, minors, session.occurrenceDate, em)
  const candidates = [...new Set([...guardiansOf.values()].flat()), ...participants.map((entry) => entry.personId)]
  const consented = await directory.liftsConsents(scope, candidates, em)
  const circle = composeCircle({ participants, guardiansOf, staff: [...staff], consented })
  return { session, circle, timeZone, today: clubDate(now, timeZone) }
}

/**
 * DD-SQ10 of the match call-up spec (#1927): when a call-up narrowed the participants, the roster's participants left
 * out stay when they or their active guardians already hold an open offer, an active request or a seat on the session
 * — read from the lifts tables only, so `activities` never reads lifts records.
 */
async function keepingLiftParties(
  container: AwilixContainer,
  scope: LiftsScope,
  session: OccurrenceFact,
  roster: Awaited<ReturnType<typeof rosterOn>>,
  narrowedIds: string[],
  em?: EntityManager,
): Promise<string[]> {
  const rosterIds = [...new Set(roster.filter((entry) => entry.role === 'participant').map((entry) => entry.personId))]
  const narrowed = new Set(narrowedIds)
  const leftOut = rosterIds.filter((id) => !narrowed.has(id))
  if (leftOut.length === 0) return narrowedIds
  const reader = em ?? container.resolve<EntityManager>('em').fork()
  const where = { ...scope, occurrenceId: session.id, deletedAt: null }
  const offers = await reader.find(LiftOffer, { ...where, status: 'open' }, { fields: ['driverPersonId'] })
  const requests = await reader.find(
    LiftRequest,
    { ...where, status: { $in: [...ACTIVE_REQUEST_STATUSES] } },
    { fields: ['requesterPersonId'] },
  )
  const seats = await reader.find(LiftPassenger, { ...where, active: true }, { fields: ['passengerPersonId'] })
  const partyIds = new Set([
    ...offers.map((row) => row.driverPersonId),
    ...requests.map((row) => row.requesterPersonId),
    ...seats.map((row) => row.passengerPersonId),
  ])
  if (partyIds.size === 0) return narrowedIds
  const guardiansOf = await personDirectory(container).activeGuardians(scope, leftOut, session.occurrenceDate, em)
  return keepLiftParties({ rosterParticipantIds: rosterIds, narrowedIds, partyIds, guardiansOf })
}

/** The caller on the session; 404 when they may not read it at all (REQ-LF06: not eligible reads as unknown). */
export async function callerOn(context: SessionContext | null, personId: string | null): Promise<CallerView> {
  if (!context || !personId) return liftsErrors.throw('lifts_session_not_found')
  const view = callerView(context.circle, personId)
  if (!view.eligible && !view.minorParticipant) return liftsErrors.throw('lifts_session_not_found')
  return view
}
