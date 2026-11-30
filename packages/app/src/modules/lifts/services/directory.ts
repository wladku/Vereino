// What `lifts` reads from other modules, only through their DI contracts (parent lifts spec *Reuse and Ownership Map*,
// LF-D01; #922): the club switch and zone (`club_core`), the session facts (`activities.occurrenceFacts`), the roster
// (`groups.directory`, behind the optional seam `lifts.calledUp`), and names, guardianships, consents and phones
// (`people.personDirectory`). No ORM relation crosses a module; ids only.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { calendarDateInZone, type CalendarDate } from '@vereino/core'
import type {
  AttendanceAnswers,
  OccurrenceFact,
  OccurrenceFactsContract,
} from '../../activities/services/occurrence-facts'
import type { ClubCoreSettingsService } from '../../club_core/services/settings'
import type { GroupDirectory, RosterEntry } from '../../groups/services/group-directory'
import type { PersonDirectory, PersonDirectoryEntry } from '../../people/services/person-directory'

export type LiftsScope = { tenantId: string; organizationId: string }

const OCCURRENCE_FACTS = 'activities.occurrenceFacts'
const GROUPS_DIRECTORY = 'groups.directory'
const PERSON_DIRECTORY = 'people.personDirectory'
const CLUB_CORE_SETTINGS = 'clubCoreSettings'
/** LF-D05: a call-up module narrows the participants of a session by registering this token. */
export const LIFTS_CALLED_UP = 'lifts.calledUp'

/** The optional seam of "who is called up" (LF-D05): the participants of a session among the roster's. */
export type LiftsCalledUp = {
  participants(scope: LiftsScope, session: OccurrenceFact, rosterParticipantIds: readonly string[]): Promise<string[]>
}

function assertRegistered(container: AwilixContainer, token: string): void {
  if (!container.hasRegistration(token)) throw new Error('[internal] lifts requires the DI service ' + token)
}

export function personDirectory(container: AwilixContainer): PersonDirectory {
  assertRegistered(container, PERSON_DIRECTORY)
  return container.resolve<PersonDirectory>(PERSON_DIRECTORY)
}

/** Whether the club has lifts on, and its zone (REQ-LF01). */
export async function clubLiftsSettings(
  container: AwilixContainer,
  scope: LiftsScope,
  em?: EntityManager,
): Promise<{ enabled: boolean; timeZone: string }> {
  assertRegistered(container, CLUB_CORE_SETTINGS)
  const settings = await container.resolve<ClubCoreSettingsService>(CLUB_CORE_SETTINGS).get(scope, em)
  return { enabled: settings.values.liftsEnabled, timeZone: settings.values.timezone }
}

export function clubDate(now: Date, timeZone: string): CalendarDate {
  return calendarDateInZone(now, timeZone)
}

/**
 * Who counts as present on each session among its participants and who has not answered yet
 * (`activities.occurrenceFacts.attendanceAnswers`; parent lifts spec REQ-LF14, #923, #974); empty when `activities` is
 * not enabled.
 */
export async function attendanceAnswers(
  container: AwilixContainer,
  scope: LiftsScope,
  sessions: readonly { occurrenceId: string; participantIds: readonly string[] }[],
  em?: EntityManager,
): Promise<Map<string, AttendanceAnswers>> {
  if (sessions.length === 0 || !container.hasRegistration(OCCURRENCE_FACTS)) return new Map()
  return container.resolve<OccurrenceFactsContract>(OCCURRENCE_FACTS).attendanceAnswers(scope, sessions, em)
}

/** The sessions among `ids` in the organization; empty when `activities` is not enabled. */
export async function sessionFacts(
  container: AwilixContainer,
  scope: LiftsScope,
  ids: readonly string[],
  em?: EntityManager,
): Promise<Map<string, OccurrenceFact>> {
  if (ids.length === 0 || !container.hasRegistration(OCCURRENCE_FACTS)) return new Map()
  return container.resolve<OccurrenceFactsContract>(OCCURRENCE_FACTS).occurrences(scope, ids, em)
}

export function rosterOn(
  container: AwilixContainer,
  scope: LiftsScope,
  groupId: string,
  date: CalendarDate,
  em?: EntityManager,
): Promise<RosterEntry[]> {
  assertRegistered(container, GROUPS_DIRECTORY)
  return container.resolve<GroupDirectory>(GROUPS_DIRECTORY).rosterOn(scope, groupId, date, em)
}

/** The roster's participants, narrowed by a registered call-up seam (LF-D05). */
export async function sessionParticipants(
  container: AwilixContainer,
  scope: LiftsScope,
  session: OccurrenceFact,
  roster: readonly RosterEntry[],
): Promise<string[]> {
  const participants = roster.filter((entry) => entry.role === 'participant').map((entry) => entry.personId)
  if (!container.hasRegistration(LIFTS_CALLED_UP)) return participants
  const narrowed = await container.resolve<LiftsCalledUp>(LIFTS_CALLED_UP).participants(scope, session, participants)
  return participants.filter((id) => narrowed.includes(id))
}

export function findPersons(
  container: AwilixContainer,
  scope: LiftsScope,
  ids: readonly string[],
  em?: EntityManager,
): Promise<Map<string, PersonDirectoryEntry>> {
  return personDirectory(container).findPersons(scope, ids, em)
}

export type { AttendanceAnswers, OccurrenceFact }
