// The records of the modules `activities` requires (club spec *Architecture*: `activities` → `groups` → `people` →
// `club_core`), read through their DI services, never through their entities: groups, rosters and external teams
// (`groups.directory`), places and the place tree (`clubCoreDirectory`, `clubCorePlaces`), persons, their accounts
// and guardians (`people.personDirectory`), and the club's settings (`clubCoreSettings`). Every required module is
// enabled with `activities`, so a missing registration is a deployment error and fails closed.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { calendarDateInZone, type CalendarDate, type OpeningHours } from '@vereino/core'
import type {
  ClubCoreDirectory,
  PlaceDirectoryEntry,
  PlaceFamily,
  PlaceOption,
  SectionDirectoryEntry,
} from '../../club_core/services/directory'
import type { ClubCorePlacesService } from '../../club_core/services/places'
import type { ClubCoreSettingsService } from '../../club_core/services/settings'
import type {
  ExternalTeamDirectoryEntry,
  ExternalTeamNameMatch,
  GroupDirectory,
  GroupDirectoryEntry,
  GroupParticipantPeriods,
  MembershipPeriod,
  RosterEntry,
} from '../../groups/services/group-directory'
import type {
  ConsentFlags,
  PersonDirectory,
  PersonDirectoryEntry,
  SharedContact,
} from '../../people/services/person-directory'

/** Tokens of the required modules' services (`club_core/di.ts`, `groups/di.ts`, `people/di.ts`). */
const CLUB_CORE_DIRECTORY = 'clubCoreDirectory'
const CLUB_CORE_PLACES = 'clubCorePlaces'
const CLUB_CORE_SETTINGS = 'clubCoreSettings'
const GROUPS_DIRECTORY = 'groups.directory'
const PEOPLE_PERSON_DIRECTORY = 'people.personDirectory'

export type ActivitiesScope = { tenantId: string; organizationId: string }

function assertRegistered(container: AwilixContainer, token: string): void {
  if (!container.hasRegistration(token)) throw new Error('[internal] activities requires the DI service ' + token)
}

function groupDirectory(container: AwilixContainer): GroupDirectory {
  assertRegistered(container, GROUPS_DIRECTORY)
  return container.resolve<GroupDirectory>(GROUPS_DIRECTORY)
}

function clubCoreDirectory(container: AwilixContainer): ClubCoreDirectory {
  assertRegistered(container, CLUB_CORE_DIRECTORY)
  return container.resolve<ClubCoreDirectory>(CLUB_CORE_DIRECTORY)
}

function personDirectory(container: AwilixContainer): PersonDirectory {
  assertRegistered(container, PEOPLE_PERSON_DIRECTORY)
  return container.resolve<PersonDirectory>(PEOPLE_PERSON_DIRECTORY)
}

export function findGroups(
  container: AwilixContainer,
  scope: ActivitiesScope,
  ids: readonly string[],
  em?: EntityManager,
): Promise<Map<string, GroupDirectoryEntry>> {
  return groupDirectory(container).findGroups(scope, ids, em)
}

export function rosterOn(
  container: AwilixContainer,
  scope: ActivitiesScope,
  groupId: string,
  date: CalendarDate,
  em?: EntityManager,
): Promise<RosterEntry[]> {
  return groupDirectory(container).rosterOn(scope, groupId, date, em)
}

/** The live, active public groups of `sectionIds` (#91): the groups the public schedule may show. */
export function publicGroups(
  container: AwilixContainer,
  scope: ActivitiesScope,
  sectionIds: readonly string[],
  em?: EntityManager,
): Promise<GroupDirectoryEntry[]> {
  return groupDirectory(container).publicGroups(scope, sectionIds, em)
}

export function findExternalTeams(
  container: AwilixContainer,
  scope: ActivitiesScope,
  ids: readonly string[],
  em?: EntityManager,
): Promise<Map<string, ExternalTeamDirectoryEntry>> {
  return groupDirectory(container).findExternalTeams(scope, ids, em)
}

/** The club's live external teams by normalized name, the oldest per name (fixture import REQ-FI04, #1853). */
export function findExternalTeamsByNames(
  container: AwilixContainer,
  scope: ActivitiesScope,
  names: readonly string[],
  em?: EntityManager,
): Promise<Map<string, ExternalTeamNameMatch>> {
  return groupDirectory(container).findExternalTeamsByNames(scope, names, em)
}

export function findPlaces(
  container: AwilixContainer,
  scope: ActivitiesScope,
  ids: readonly string[],
  em?: EntityManager,
): Promise<Map<string, PlaceDirectoryEntry>> {
  return clubCoreDirectory(container).findPlaces(scope, ids, em)
}

export function findSections(
  container: AwilixContainer,
  scope: ActivitiesScope,
  ids: readonly string[],
  em?: EntityManager,
): Promise<Map<string, SectionDirectoryEntry>> {
  return clubCoreDirectory(container).findSections(scope, ids, em)
}

/** The live active places of the club with their parent's name and whether they are a leaf (the event form, #140). */
export function placeOptions(
  container: AwilixContainer,
  scope: ActivitiesScope,
  em?: EntityManager,
): Promise<PlaceOption[]> {
  return clubCoreDirectory(container).placeOptions(scope, em)
}

/** The live active sections of the club, by name: all (`sectionIds` null) or those among `sectionIds` (#376). */
export function listSectionsAmong(
  container: AwilixContainer,
  scope: ActivitiesScope,
  sectionIds: readonly string[] | null,
  em?: EntityManager,
): Promise<SectionDirectoryEntry[]> {
  return clubCoreDirectory(container).listSections(scope, sectionIds, em)
}

/** The live active groups of the club, by name: all (`sectionIds` null) or those of `sectionIds` (#376). */
export function listGroupsInSections(
  container: AwilixContainer,
  scope: ActivitiesScope,
  sectionIds: readonly string[] | null,
  em?: EntityManager,
): Promise<GroupDirectoryEntry[]> {
  if (sectionIds && sectionIds.length === 0) return Promise.resolve([])
  return groupDirectory(container).listGroups(scope, sectionIds ? { sectionIds } : null, em)
}

/** The live active groups among `groupIds`, by name (the coach's own groups of the event form, #140). */
export function listGroupsAmong(
  container: AwilixContainer,
  scope: ActivitiesScope,
  groupIds: readonly string[],
  em?: EntityManager,
): Promise<GroupDirectoryEntry[]> {
  if (groupIds.length === 0) return Promise.resolve([])
  return groupDirectory(container).listGroups(scope, { groupIds }, em)
}

export function placeFamily(
  container: AwilixContainer,
  scope: ActivitiesScope,
  placeId: string,
  em?: EntityManager,
): Promise<PlaceFamily | null> {
  return clubCoreDirectory(container).placeFamily(scope, placeId, em)
}

/** 404 for an unknown place, 422 `place_not_bookable` for a place with children (club spec glossary *Place*). */
export function assertBookablePlace(
  container: AwilixContainer,
  scope: ActivitiesScope,
  placeId: string,
  em?: EntityManager,
): Promise<void> {
  assertRegistered(container, CLUB_CORE_PLACES)
  return container.resolve<ClubCorePlacesService>(CLUB_CORE_PLACES).assertBookableLeaf(scope, placeId, em)
}

/**
 * The opening hours that apply to each place, its own or inherited (facilities spec DD-41); null for no limit
 * (facilities parity spec DD-R15: the one-off event check, #288).
 */
export function placeOpeningHours(
  container: AwilixContainer,
  scope: ActivitiesScope,
  placeIds: readonly string[],
  em?: EntityManager,
): Promise<Map<string, OpeningHours | null>> {
  assertRegistered(container, CLUB_CORE_PLACES)
  return container.resolve<ClubCorePlacesService>(CLUB_CORE_PLACES).openingHours(scope, placeIds, em)
}

export function findPersons(
  container: AwilixContainer,
  scope: ActivitiesScope,
  ids: readonly string[],
  em?: EntityManager,
): Promise<Map<string, PersonDirectoryEntry>> {
  return personDirectory(container).findPersons(scope, ids, em)
}

export function findUserIds(
  container: AwilixContainer,
  scope: ActivitiesScope,
  ids: readonly string[],
  em?: EntityManager,
): Promise<Map<string, string>> {
  return personDirectory(container).findUserIds(scope, ids, em)
}

export function activeGuardians(
  container: AwilixContainer,
  scope: ActivitiesScope,
  wardIds: readonly string[],
  today: CalendarDate,
  em?: EntityManager,
): Promise<Map<string, string[]>> {
  return personDirectory(container).activeGuardians(scope, wardIds, today, em)
}

/** The live coordinators of a section on `date` (the coordinators told of a coach's cancellation, #139). Ids only. */
export function sectionCoordinatorIdsOn(
  container: AwilixContainer,
  scope: ActivitiesScope,
  sectionId: string,
  date: CalendarDate,
  em?: EntityManager,
): Promise<string[]> {
  return personDirectory(container).sectionCoordinatorIdsOn(scope, sectionId, date, em)
}

/** The participant memberships of persons overlapping a window of club-zone dates (the member calendar, #32). */
export function membershipsOf(
  container: AwilixContainer,
  scope: ActivitiesScope,
  personIds: readonly string[],
  window: { from: CalendarDate; to: CalendarDate },
  em?: EntityManager,
): Promise<MembershipPeriod[]> {
  return groupDirectory(container).membershipsOf(scope, personIds, window, em)
}

/** The participant periods of groups overlapping a window, and each group's season (attendance statistics, #1687). */
export function participantPeriodsOf(
  container: AwilixContainer,
  scope: ActivitiesScope,
  groupIds: readonly string[],
  window: { from: CalendarDate; to: CalendarDate },
  em?: EntityManager,
): Promise<GroupParticipantPeriods> {
  return groupDirectory(container).participantPeriodsOf(scope, groupIds, window, em)
}

/**
 * The persons who may coach on `date` (README B-14, #93): an active `coach` role assignment (`people`) or an active
 * `coach` / `assistant` membership of any group (`groups`). Ids only, unique.
 */
export async function coachCandidateIds(
  container: AwilixContainer,
  scope: ActivitiesScope,
  date: CalendarDate,
  em?: EntityManager,
): Promise<string[]> {
  const [assigned, leaders] = await Promise.all([
    personDirectory(container).roleHolderIdsOn(scope, 'coach', date, em),
    groupDirectory(container).leaderIdsOn(scope, date, em),
  ])
  return [...new Set([...assigned, ...leaders])]
}

/**
 * Who handles a session left without a coach on `date` (E06-S13 #95): the coordinators of its section, or — when the
 * section has none — the club administrators. Person ids, unique.
 */
export async function coachNeededHandlerIds(
  container: AwilixContainer,
  scope: ActivitiesScope,
  sectionId: string,
  date: CalendarDate,
  em?: EntityManager,
): Promise<string[]> {
  const directory = personDirectory(container)
  const coordinators = await directory.sectionCoordinatorIdsOn(scope, sectionId, date, em)
  return coordinators.length > 0 ? coordinators : directory.roleHolderIdsOn(scope, 'club_admin', date, em)
}

/** The club administrators on `date` (event photos spec REQ-I09: the managers of every club event). */
export function clubAdminIds(
  container: AwilixContainer,
  scope: ActivitiesScope,
  date: CalendarDate,
  em?: EntityManager,
): Promise<string[]> {
  return personDirectory(container).roleHolderIdsOn(scope, 'club_admin', date, em)
}

/** The persons among `ids` who consented to showing their wards' presence to other guardians (REQ-006, #32). */
export function presenceConsents(
  container: AwilixContainer,
  scope: ActivitiesScope,
  ids: readonly string[],
  em?: EntityManager,
): Promise<Set<string>> {
  return personDirectory(container).presenceConsents(scope, ids, em)
}

/** The persons among `ids` who share their contacts with coaches and have an account (REQ-037, #34). Ids only. */
export function contactConsents(
  container: AwilixContainer,
  scope: ActivitiesScope,
  ids: readonly string[],
): Promise<Set<string>> {
  return personDirectory(container).contactConsents(scope, ids)
}

/** The consenting persons' names, phone and e-mail — only after the read was authorized and logged (#34). */
export function sharedContacts(
  container: AwilixContainer,
  scope: ActivitiesScope,
  ids: readonly string[],
): Promise<Map<string, SharedContact>> {
  return personDirectory(container).sharedContacts(scope, ids)
}

/**
 * The `image` and `trips` consent flags of the persons among `ids` on `today` (people life-cycle spec REQ-L10, #309):
 * two booleans per participant, for the coach of the session only — the caller decides that. An empty map when the
 * installed `people` does not offer the contract yet (no flags are shown).
 */
export async function consentFlags(
  container: AwilixContainer,
  scope: ActivitiesScope,
  ids: readonly string[],
  today: CalendarDate,
  em?: EntityManager,
): Promise<Map<string, ConsentFlags>> {
  const directory = personDirectory(container)
  if (typeof directory.consentFlags !== 'function') return new Map()
  return directory.consentFlags(scope, ids, today, em)
}

/**
 * Whether the image of each person among `ids` may be published on `today` (event photos spec BR-I02, BR-I03; #872):
 * one boolean per live person. Fails closed: an empty map (no person publishable) when the installed `people` does not
 * offer the contract.
 */
export async function imagePublishable(
  container: AwilixContainer,
  scope: ActivitiesScope,
  ids: readonly string[],
  today: CalendarDate,
  em?: EntityManager,
): Promise<Map<string, boolean>> {
  if (ids.length === 0) return new Map()
  const directory = personDirectory(container)
  if (typeof directory.imagePublishable !== 'function') return new Map()
  return directory.imagePublishable(scope, [...new Set(ids)], today, em)
}

/** The live persons of the club whose name matches `term` (people search), or null for no filter. */
export function searchPersonIds(
  container: AwilixContainer,
  scope: ActivitiesScope,
  term: string,
  em?: EntityManager,
): Promise<Set<string> | null> {
  return personDirectory(container).searchPersonIds(scope, term, em)
}

/**
 * The club's time zone (club spec DD-37: `Europe/Warsaw` by default). The club settings reads below take the caller's
 * `em` inside a write transaction, so they read on its connection instead of a second pooled one (#728, #836).
 */
export async function clubTimeZone(
  container: AwilixContainer,
  scope: ActivitiesScope,
  em?: EntityManager,
): Promise<string> {
  assertRegistered(container, CLUB_CORE_SETTINGS)
  return (await container.resolve<ClubCoreSettingsService>(CLUB_CORE_SETTINGS).get(scope, em)).values.timezone
}

/** The club's PZPN-certified school (SZSP copy view spec REQ-SZ01, DD-SZ02; #1020): the level and its sections. */
export type ClubPzpnSchool = {
  level: 'green' | 'bronze' | 'silver' | 'gold' | null
  timeZone: string
  sectionIds: ReadonlySet<string>
}

/** The certification level, the club zone and the school sections (none read while the club has no level). */
export async function clubPzpnSchool(
  container: AwilixContainer,
  scope: ActivitiesScope,
  em?: EntityManager,
): Promise<ClubPzpnSchool> {
  assertRegistered(container, CLUB_CORE_SETTINGS)
  const service = container.resolve<ClubCoreSettingsService>(CLUB_CORE_SETTINGS)
  const { values } = await service.get(scope, em)
  const level = values.pzpnCertificationLevel
  const sectionIds = level === null ? [] : await service.pzpnSchoolSectionIds(scope, em)
  return { level, timeZone: values.timezone, sectionIds: new Set(sectionIds) }
}

/** The club setting `cover_confirmation` as stored (#1581, DD-CS04; `coordinator` by default). */
export async function coverConfirmationSetting(
  container: AwilixContainer,
  scope: ActivitiesScope,
  em?: EntityManager,
): Promise<string> {
  assertRegistered(container, CLUB_CORE_SETTINGS)
  return (await container.resolve<ClubCoreSettingsService>(CLUB_CORE_SETTINGS).get(scope, em)).values.coverConfirmation
}

/** The club setting `coach_may_cancel` (#199, club spec DD-37; yes by default). */
export async function coachMayCancel(
  container: AwilixContainer,
  scope: ActivitiesScope,
  em?: EntityManager,
): Promise<boolean> {
  assertRegistered(container, CLUB_CORE_SETTINGS)
  return (await container.resolve<ClubCoreSettingsService>(CLUB_CORE_SETTINGS).get(scope, em)).values.coachMayCancel
}

/** The club settings the declarations read (club spec REQ-006, REQ-007; D-022, D-026): the zone, the kinds, the visibility. */
export type AttendanceSettings = {
  timeZone: string
  /** `absence_only` or `confirm` per activity type (`declaration_kinds`). */
  declarationKinds: Record<string, 'absence_only' | 'confirm'>
  /** `none` or `consented` (`show_called_up_children`, R15). */
  showCalledUpChildren: 'none' | 'consented'
}

export async function attendanceSettings(
  container: AwilixContainer,
  scope: ActivitiesScope,
  em?: EntityManager,
): Promise<AttendanceSettings> {
  assertRegistered(container, CLUB_CORE_SETTINGS)
  const { values } = await container.resolve<ClubCoreSettingsService>(CLUB_CORE_SETTINGS).get(scope, em)
  return {
    timeZone: values.timezone,
    declarationKinds: values.declarationKinds,
    showCalledUpChildren: values.showCalledUpChildren,
  }
}

/** The club's zone and today's date in it (S3.5: `now` is a parameter). */
export async function clubClock(
  container: AwilixContainer,
  scope: ActivitiesScope,
  now: Date = new Date(),
  em?: EntityManager,
): Promise<{ timeZone: string; today: CalendarDate }> {
  const timeZone = await clubTimeZone(container, scope, em)
  return { timeZone, today: calendarDateInZone(now, timeZone) }
}
