// The lifts facts of one session (parent lifts spec LF-D02, REQ-LF06; #922): the session, its circle composed from the
// roster, the guardianships, the staff and the consents, and the club's zone. Read per request, never stored.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { isAdultOn, type CalendarDate } from '@vereino/core'
import { liftsErrors } from '../api/errors'
import { callerView, composeCircle, type CallerView, type Circle } from '../lib/circle'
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

/** A person is a minor on `today` when their birth date says so; an unknown birth date counts as an adult. */
export function isMinorOn(birthDate: string | null | undefined, today: CalendarDate): boolean {
  return Boolean(birthDate) && !isAdultOn(birthDate as string, today)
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
  const participantIds = await sessionParticipants(container, scope, session, roster)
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

/** The caller on the session; 404 when they may not read it at all (REQ-LF06: not eligible reads as unknown). */
export async function callerOn(context: SessionContext | null, personId: string | null): Promise<CallerView> {
  if (!context || !personId) return liftsErrors.throw('lifts_session_not_found')
  const view = callerView(context.circle, personId)
  if (!view.eligible && !view.minorParticipant) return liftsErrors.throw('lifts_session_not_found')
  return view
}
