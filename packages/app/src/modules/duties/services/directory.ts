// What `duties` reads from other modules, only through their DI contracts (volunteer duty spec *Reuse and Ownership Map*,
// VD-D01; #1126): the club's zone (`club_core`), the session facts (`activities.occurrenceFacts`), rosters and the groups
// of a section (`groups.directory`), a club event's part sessions (`activities.occurrenceFacts.clubEventParts`) and the
// event of a session (`activities.clubEventFacts`) for slots on a club event as a whole (phase 5, #1130), and names, guardianships, coordinators and shared contacts
// (`people.personDirectory`). No ORM relation crosses a module; ids only.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { calendarDateInZone, type CalendarDate } from '@vereino/core'
import type { ClubEventFactsContract } from '../../activities/services/club-event-facts'
import type {
  ClubEventPartsFact,
  OccurrenceFact,
  OccurrenceFactsContract,
} from '../../activities/services/occurrence-facts'
import type { ClubCoreDirectory, SectionDirectoryEntry } from '../../club_core/services/directory'
import type { ClubCoreSettingsService } from '../../club_core/services/settings'
import type {
  GroupDirectory,
  GroupDirectoryEntry,
  MembershipPeriod,
  RosterEntry,
} from '../../groups/services/group-directory'
import type { PersonDirectory, PersonDirectoryEntry, SharedContact } from '../../people/services/person-directory'

export type DutiesScope = { tenantId: string; organizationId: string }

const OCCURRENCE_FACTS = 'activities.occurrenceFacts'
const CLUB_EVENT_FACTS = 'activities.clubEventFacts'
const GROUPS_DIRECTORY = 'groups.directory'
const PERSON_DIRECTORY = 'people.personDirectory'
const CLUB_CORE_SETTINGS = 'clubCoreSettings'
const CLUB_CORE_DIRECTORY = 'clubCoreDirectory'

function assertRegistered(container: AwilixContainer, token: string): void {
  if (!container.hasRegistration(token)) throw new Error('[internal] duties requires the DI service ' + token)
}

export function personDirectory(container: AwilixContainer): PersonDirectory {
  assertRegistered(container, PERSON_DIRECTORY)
  return container.resolve<PersonDirectory>(PERSON_DIRECTORY)
}

function groupDirectory(container: AwilixContainer): GroupDirectory {
  assertRegistered(container, GROUPS_DIRECTORY)
  return container.resolve<GroupDirectory>(GROUPS_DIRECTORY)
}

/** The club's zone. */
export async function clubTimeZone(
  container: AwilixContainer,
  scope: DutiesScope,
  em?: EntityManager,
): Promise<string> {
  assertRegistered(container, CLUB_CORE_SETTINGS)
  const settings = await container.resolve<ClubCoreSettingsService>(CLUB_CORE_SETTINGS).get(scope, em)
  return settings.values.timezone
}

export function clubDate(now: Date, timeZone: string): CalendarDate {
  return calendarDateInZone(now, timeZone)
}

/** The sessions among `ids` in the organization (cancelled ones included, removed ones absent). */
export async function sessionFacts(
  container: AwilixContainer,
  scope: DutiesScope,
  ids: readonly string[],
  em?: EntityManager,
): Promise<Map<string, OccurrenceFact>> {
  if (ids.length === 0 || !container.hasRegistration(OCCURRENCE_FACTS)) return new Map()
  return container.resolve<OccurrenceFactsContract>(OCCURRENCE_FACTS).occurrences(scope, ids, em)
}

/**
 * A club event with its part sessions (REQ-VD16, Q-VD06b); null for a removed, unknown or other-club event, and while
 * `activities` is not installed.
 */
export async function clubEventParts(
  container: AwilixContainer,
  scope: DutiesScope,
  clubEventId: string,
  em?: EntityManager,
): Promise<ClubEventPartsFact | null> {
  if (!container.hasRegistration(OCCURRENCE_FACTS)) return null
  return container.resolve<OccurrenceFactsContract>(OCCURRENCE_FACTS).clubEventParts(scope, clubEventId, em)
}

/** The club event a session is a part of, or null. */
export async function clubEventOfOccurrence(
  container: AwilixContainer,
  scope: DutiesScope,
  occurrenceId: string,
  em?: EntityManager,
): Promise<string | null> {
  if (!container.hasRegistration(CLUB_EVENT_FACTS)) return null
  return container.resolve<ClubEventFactsContract>(CLUB_EVENT_FACTS).clubEventOfOccurrence(scope, occurrenceId, em)
}

export function rosterOn(
  container: AwilixContainer,
  scope: DutiesScope,
  groupId: string,
  date: CalendarDate,
  em?: EntityManager,
): Promise<RosterEntry[]> {
  return groupDirectory(container).rosterOn(scope, groupId, date, em)
}

/** The live groups of a section (the `section` audience; the rosters of the session date decide who counts). */
export function groupsOfSection(
  container: AwilixContainer,
  scope: DutiesScope,
  sectionId: string,
  em?: EntityManager,
): Promise<GroupDirectoryEntry[]> {
  return groupDirectory(container).listGroups(scope, { sectionIds: [sectionId] }, em)
}

export function findPersons(
  container: AwilixContainer,
  scope: DutiesScope,
  ids: readonly string[],
  em?: EntityManager,
): Promise<Map<string, PersonDirectoryEntry>> {
  if (ids.length === 0) return Promise.resolve(new Map<string, PersonDirectoryEntry>())
  return personDirectory(container).findPersons(scope, ids, em)
}

export function activeGuardians(
  container: AwilixContainer,
  scope: DutiesScope,
  wardIds: readonly string[],
  date: CalendarDate,
  em?: EntityManager,
): Promise<Map<string, string[]>> {
  if (wardIds.length === 0) return Promise.resolve(new Map<string, string[]>())
  return personDirectory(container).activeGuardians(scope, wardIds, date, em)
}

/** The section's coordinators on `date` (the addressees of a "volunteer left" notice). */
export function sectionCoordinators(
  container: AwilixContainer,
  scope: DutiesScope,
  sectionId: string | null | undefined,
  date: CalendarDate,
  em?: EntityManager,
): Promise<string[]> {
  // A slot on a whole-club event has no section, so no section coordinator to tell.
  if (!sectionId) return Promise.resolve([])
  return personDirectory(container).sectionCoordinatorIdsOn(scope, sectionId, date, em)
}

/** VD-D04: the consent-gated contacts; call only after the read was authorized and logged. */
export function sharedContacts(
  container: AwilixContainer,
  scope: DutiesScope,
  ids: readonly string[],
): Promise<Map<string, SharedContact>> {
  if (ids.length === 0) return Promise.resolve(new Map<string, SharedContact>())
  return personDirectory(container).sharedContacts(scope, ids)
}

/**
 * The live active sections of the club, by name: all of them (`sectionIds` null) or those among `sectionIds` (the
 * sections whose templates a coordinator edits, phase 2, #1127).
 */
export function listSections(
  container: AwilixContainer,
  scope: DutiesScope,
  sectionIds: readonly string[] | null,
  em?: EntityManager,
): Promise<SectionDirectoryEntry[]> {
  if (sectionIds !== null && sectionIds.length === 0) return Promise.resolve([])
  assertRegistered(container, CLUB_CORE_DIRECTORY)
  return container.resolve<ClubCoreDirectory>(CLUB_CORE_DIRECTORY).listSections(scope, sectionIds, em)
}

/** The live groups among `ids`, by id (a coach's groups and their sections). */
export function findGroups(
  container: AwilixContainer,
  scope: DutiesScope,
  ids: readonly string[],
  em?: EntityManager,
): Promise<Map<string, GroupDirectoryEntry>> {
  if (ids.length === 0) return Promise.resolve(new Map<string, GroupDirectoryEntry>())
  return groupDirectory(container).findGroups(scope, ids, em)
}

/** The memberships of `personIds` overlapping the window of club-zone dates (`/api/duties/my`, phase 2, #1127). */
export function membershipsOf(
  container: AwilixContainer,
  scope: DutiesScope,
  personIds: readonly string[],
  window: { from: CalendarDate; to: CalendarDate },
  em?: EntityManager,
): Promise<MembershipPeriod[]> {
  return groupDirectory(container).membershipsOf(scope, personIds, window, em)
}

export type { ClubEventPartsFact, OccurrenceFact, SectionDirectoryEntry }
