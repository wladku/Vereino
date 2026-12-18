// The records of the modules `club_documents` requires (participation declarations spec *Reuse and Ownership Map*,
// DD-PD01; #1697), read through their DI services, never through their entities: sections, the club's name and zone
// (`clubCoreDirectory`, `clubCoreSettings`), groups, rosters and memberships (`groups.directory`), and persons with
// their birth dates and active guardians (`people.personDirectory`). Every required module is enabled with
// `club_documents`, so a missing registration is a deployment error and fails closed.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { calendarDateInZone, type CalendarDate } from '@vereino/core'
import type { ClubCoreDirectory, SectionDirectoryEntry } from '../../club_core/services/directory'
import type { ClubCoreSettingsService } from '../../club_core/services/settings'
import type { GroupDirectory, GroupDirectoryEntry } from '../../groups/services/group-directory'
import type { PersonDirectory, PersonDirectoryEntry } from '../../people/services/person-directory'
import type { SubjectMembership } from '../lib/status'

const CLUB_CORE_DIRECTORY = 'clubCoreDirectory'
const CLUB_CORE_SETTINGS = 'clubCoreSettings'
const GROUPS_DIRECTORY = 'groups.directory'
const PEOPLE_PERSON_DIRECTORY = 'people.personDirectory'

export type DocumentsScope = { tenantId: string; organizationId: string }

function assertRegistered(container: AwilixContainer, token: string): void {
  if (!container.hasRegistration(token)) throw new Error('[internal] club_documents requires the DI service ' + token)
}

function groups(container: AwilixContainer): GroupDirectory {
  assertRegistered(container, GROUPS_DIRECTORY)
  return container.resolve<GroupDirectory>(GROUPS_DIRECTORY)
}

function people(container: AwilixContainer): PersonDirectory {
  assertRegistered(container, PEOPLE_PERSON_DIRECTORY)
  return container.resolve<PersonDirectory>(PEOPLE_PERSON_DIRECTORY)
}

function clubDirectory(container: AwilixContainer): ClubCoreDirectory {
  assertRegistered(container, CLUB_CORE_DIRECTORY)
  return container.resolve<ClubCoreDirectory>(CLUB_CORE_DIRECTORY)
}

function settings(container: AwilixContainer): ClubCoreSettingsService {
  assertRegistered(container, CLUB_CORE_SETTINGS)
  return container.resolve<ClubCoreSettingsService>(CLUB_CORE_SETTINGS)
}

/** A fresh EntityManager of the request container, for the reads of a route. */
export function forkEm(container: AwilixContainer): EntityManager {
  return container.resolve<EntityManager>('em').fork()
}

export type { EntityManager }

/** The club's zone and today's date in it. */
export async function clubClock(
  container: AwilixContainer,
  scope: DocumentsScope,
  now: Date,
  em?: EntityManager,
): Promise<{ timeZone: string; today: CalendarDate }> {
  const timeZone = (await settings(container).get(scope, em)).values.timezone
  return { timeZone, today: calendarDateInZone(now, timeZone) }
}

export function clubName(container: AwilixContainer, scope: DocumentsScope, em?: EntityManager) {
  return settings(container).organizationName(scope, em)
}

/** The club's public slug (its address), or null while it has none. */
export async function clubPublicSlug(
  container: AwilixContainer,
  scope: DocumentsScope,
  em?: EntityManager,
): Promise<string | null> {
  return (await settings(container).get(scope, em)).publicSettings.publicSlug
}

export function findSections(
  container: AwilixContainer,
  scope: DocumentsScope,
  ids: readonly string[],
  em?: EntityManager,
): Promise<Map<string, SectionDirectoryEntry>> {
  if (ids.length === 0) return Promise.resolve(new Map<string, SectionDirectoryEntry>())
  return clubDirectory(container).findSections(scope, ids, em)
}

export function findGroups(
  container: AwilixContainer,
  scope: DocumentsScope,
  ids: readonly string[],
  em?: EntityManager,
): Promise<Map<string, GroupDirectoryEntry>> {
  if (ids.length === 0) return Promise.resolve(new Map<string, GroupDirectoryEntry>())
  return groups(container).findGroups(scope, ids, em)
}

/** The live active groups of the club: all (`sectionIds` null) or those of the sections. */
export function listGroups(
  container: AwilixContainer,
  scope: DocumentsScope,
  filter: { sectionIds?: readonly string[]; groupIds?: readonly string[] } | null,
  em?: EntityManager,
): Promise<GroupDirectoryEntry[]> {
  return groups(container).listGroups(scope, filter, em)
}

/** The participants of one group active on `date` (ids). */
export async function participantsOf(
  container: AwilixContainer,
  scope: DocumentsScope,
  groupId: string,
  date: CalendarDate,
  em?: EntityManager,
): Promise<string[]> {
  const roster = await groups(container).rosterOn(scope, groupId, date, em)
  return [...new Set(roster.filter((entry) => entry.role === 'participant').map((entry) => entry.personId))]
}

/** Each person's participant memberships active on `date`, with the group's section. */
export async function participantMemberships(
  container: AwilixContainer,
  scope: DocumentsScope,
  personIds: readonly string[],
  date: CalendarDate,
  em?: EntityManager,
): Promise<Map<string, SubjectMembership[]>> {
  const result = new Map<string, SubjectMembership[]>(personIds.map((id) => [id, []]))
  if (personIds.length === 0) return result
  const periods = await groups(container).membershipsOf(scope, personIds, { from: date, to: date }, em)
  const active = periods.filter(
    (row) => row.role === 'participant' && row.validFrom <= date && (row.validTo === null || row.validTo >= date),
  )
  const groupsById = await findGroups(container, scope, [...new Set(active.map((row) => row.groupId))], em)
  for (const row of active) {
    const group = groupsById.get(row.groupId)
    if (!group) continue
    result.get(row.personId)?.push({ groupId: group.id, sectionId: group.sectionId })
  }
  return result
}

export function findPersons(
  container: AwilixContainer,
  scope: DocumentsScope,
  ids: readonly string[],
  em?: EntityManager,
): Promise<Map<string, PersonDirectoryEntry>> {
  if (ids.length === 0) return Promise.resolve(new Map<string, PersonDirectoryEntry>())
  return people(container).findPersons(scope, ids, em)
}

/** The active guardians of each ward on `date`, by ward id. */
export function activeGuardians(
  container: AwilixContainer,
  scope: DocumentsScope,
  wardIds: readonly string[],
  date: CalendarDate,
  em?: EntityManager,
): Promise<Map<string, string[]>> {
  if (wardIds.length === 0) return Promise.resolve(new Map<string, string[]>())
  return people(container).activeGuardians(scope, wardIds, date, em)
}

/** The display name of a person entry (`first last`; an anonymised person reads as "Former member"). */
export function displayName(entry: PersonDirectoryEntry | undefined): string | null {
  if (!entry) return null
  return [entry.firstName, entry.lastName].filter((part) => part && part.length > 0).join(' ')
}
