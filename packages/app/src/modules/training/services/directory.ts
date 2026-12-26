// The records of other modules `training` reads, through their DI services, never their entities (training outlines
// spec DD-O07a): sessions and activities from the optional `activities.occurrenceFacts` (without `activities` there
// are no sessions to attach to, so every lookup answers empty), groups from `groups.directory` and persons from
// `people.personDirectory` (both required modules, so a missing registration fails closed).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { calendarDateInZone } from '@vereino/core'
import type { ActivityFact, OccurrenceFact, OccurrenceFactsContract } from '../../activities/services/occurrence-facts'
import type { ClubCoreDirectory } from '../../club_core/services/directory'
import type { ClubCoreSettingsService } from '../../club_core/services/settings'
import type { GroupDirectory, GroupDirectoryEntry, GroupSeasonRange } from '../../groups/services/group-directory'
import type { PersonDirectory, PersonDirectoryEntry } from '../../people/services/person-directory'

export type { ActivityFact, OccurrenceFact }

export type TrainingScope = { tenantId: string; organizationId: string }

const OCCURRENCE_FACTS = 'activities.occurrenceFacts'
const GROUPS_DIRECTORY = 'groups.directory'
const PEOPLE_PERSON_DIRECTORY = 'people.personDirectory'
const CLUB_CORE_SETTINGS = 'clubCoreSettings'

function assertRegistered(container: AwilixContainer, token: string): void {
  if (!container.hasRegistration(token)) throw new Error('[internal] training requires the DI service ' + token)
}

function occurrenceFacts(container: AwilixContainer): OccurrenceFactsContract | null {
  return container.hasRegistration(OCCURRENCE_FACTS)
    ? container.resolve<OccurrenceFactsContract>(OCCURRENCE_FACTS)
    : null
}

export async function findOccurrences(
  container: AwilixContainer,
  scope: TrainingScope,
  ids: readonly string[],
  em?: EntityManager,
): Promise<Map<string, OccurrenceFact>> {
  const facts = occurrenceFacts(container)
  if (!facts || ids.length === 0) return new Map()
  return facts.occurrences(scope, ids, em)
}

export async function findOccurrence(
  container: AwilixContainer,
  scope: TrainingScope,
  id: string,
  em?: EntityManager,
): Promise<OccurrenceFact | null> {
  return (await findOccurrences(container, scope, [id], em)).get(id) ?? null
}

export async function findActivity(
  container: AwilixContainer,
  scope: TrainingScope,
  id: string,
  em?: EntityManager,
): Promise<ActivityFact | null> {
  const facts = occurrenceFacts(container)
  if (!facts) return null
  return (await facts.activities(scope, [id], em)).get(id) ?? null
}

export async function upcomingSessions(
  container: AwilixContainer,
  scope: TrainingScope,
  activityId: string,
  from: Date,
  em?: EntityManager,
): Promise<OccurrenceFact[]> {
  const facts = occurrenceFacts(container)
  if (!facts) return []
  return facts.upcomingSessions(scope, activityId, from, em)
}

/** The sessions of a group from `window.from` to `window.to` (club-calendar days, every status), by start (#2026). */
export async function groupSessionsBetween(
  container: AwilixContainer,
  scope: TrainingScope,
  groupId: string,
  window: { from: string; to: string },
  em?: EntityManager,
): Promise<OccurrenceFact[]> {
  const facts = occurrenceFacts(container)
  if (!facts) return []
  return facts.sessionsOfGroupBetween(scope, groupId, window, em)
}

/**
 * The live active groups of the club among `filter` (all of them for null), by name: the groups a caller's grants
 * reach — a coach's groups, a coordinator's sections' groups, every group for the administrator (#2026).
 */
export function listGroups(
  container: AwilixContainer,
  scope: TrainingScope,
  filter: { sectionIds?: readonly string[]; groupIds?: readonly string[] } | null,
  em?: EntityManager,
): Promise<GroupDirectoryEntry[]> {
  assertRegistered(container, GROUPS_DIRECTORY)
  return container.resolve<GroupDirectory>(GROUPS_DIRECTORY).listGroups(scope, filter, em)
}

export function findGroups(
  container: AwilixContainer,
  scope: TrainingScope,
  ids: readonly string[],
  em?: EntityManager,
): Promise<Map<string, GroupDirectoryEntry>> {
  assertRegistered(container, GROUPS_DIRECTORY)
  return container.resolve<GroupDirectory>(GROUPS_DIRECTORY).findGroups(scope, ids, em)
}

export function findPersons(
  container: AwilixContainer,
  scope: TrainingScope,
  ids: readonly string[],
  em?: EntityManager,
): Promise<Map<string, PersonDirectoryEntry>> {
  assertRegistered(container, PEOPLE_PERSON_DIRECTORY)
  return container.resolve<PersonDirectory>(PEOPLE_PERSON_DIRECTORY).findPersons(scope, ids, em)
}

/** The `auth` user id of every person among `ids` with an account, by person id (the returned-outline notice, #2028). */
export function userIdsOf(
  container: AwilixContainer,
  scope: TrainingScope,
  ids: readonly string[],
  em?: EntityManager,
): Promise<Map<string, string>> {
  assertRegistered(container, PEOPLE_PERSON_DIRECTORY)
  return container.resolve<PersonDirectory>(PEOPLE_PERSON_DIRECTORY).findUserIds(scope, ids, em)
}

/**
 * The club's display name for the print header: the short name from the club settings, else the organization's. The
 * club settings reads here take the caller's `em` inside a write transaction, so they read on its connection (#836).
 */
export async function clubName(
  container: AwilixContainer,
  scope: TrainingScope,
  em?: EntityManager,
): Promise<string | null> {
  assertRegistered(container, CLUB_CORE_SETTINGS)
  const settings = container.resolve<ClubCoreSettingsService>(CLUB_CORE_SETTINGS)
  const { values } = await settings.get(scope, em)
  return values.shortName ?? (await settings.organizationName(scope, em))
}

/**
 * The persons who lead the group on `date`: a live `coach` or `assistant` membership (training outlines spec DD-O12:
 * every coach or assistant of the session's group records a use at close, so each of them may rate).
 */
export async function groupLeadersOn(
  container: AwilixContainer,
  scope: TrainingScope,
  groupId: string,
  date: string,
  em?: EntityManager,
): Promise<string[]> {
  assertRegistered(container, GROUPS_DIRECTORY)
  const roster = await container.resolve<GroupDirectory>(GROUPS_DIRECTORY).rosterOn(scope, groupId, date, em)
  return [...new Set(roster.filter((entry) => LEADER_ROLES.has(entry.role)).map((entry) => entry.personId))]
}

const LEADER_ROLES = new Set<string>(['coach', 'assistant'])

/** The public names ("First L.") of the persons who gave the name consent (DD-29); the others are absent. */
export function findPublicNames(
  container: AwilixContainer,
  scope: TrainingScope,
  ids: readonly string[],
  em?: EntityManager,
): Promise<Map<string, string>> {
  assertRegistered(container, PEOPLE_PERSON_DIRECTORY)
  return container.resolve<PersonDirectory>(PEOPLE_PERSON_DIRECTORY).publicNames(scope, ids, em)
}

/** Today in the club's time zone (`ClubSettings.timezone`), as a `YYYY-MM-DD` calendar day. */
export async function clubToday(
  container: AwilixContainer,
  scope: TrainingScope,
  now: Date = new Date(),
): Promise<string> {
  assertRegistered(container, CLUB_CORE_SETTINGS)
  const { values } = await container.resolve<ClubCoreSettingsService>(CLUB_CORE_SETTINGS).get(scope)
  return calendarDateInZone(now, values.timezone)
}

/** The club's widest outline library level (`ClubSettings.outlineLibraryMaxVisibility`, B-O1, BR-O4). */
export async function clubLibraryLevel(
  container: AwilixContainer,
  scope: TrainingScope,
  em?: EntityManager,
): Promise<string> {
  assertRegistered(container, CLUB_CORE_SETTINGS)
  const { values } = await container.resolve<ClubCoreSettingsService>(CLUB_CORE_SETTINGS).get(scope, em)
  return values.outlineLibraryMaxVisibility
}

/** Who writes the season plan (`ClubSettings.trainingPlanAuthor`, season plan and inspection pack spec Q3; #2027). */
export async function clubPlanAuthor(
  container: AwilixContainer,
  scope: TrainingScope,
  em?: EntityManager,
): Promise<'coach' | 'coordinator'> {
  assertRegistered(container, CLUB_CORE_SETTINGS)
  const { values } = await container.resolve<ClubCoreSettingsService>(CLUB_CORE_SETTINGS).get(scope, em)
  return values.trainingPlanAuthor
}

/** Per live group of the club among `ids`: its live season range, or null without one (#2027). */
export function groupSeasons(
  container: AwilixContainer,
  scope: TrainingScope,
  ids: readonly string[],
  em?: EntityManager,
): Promise<Map<string, GroupSeasonRange | null>> {
  assertRegistered(container, GROUPS_DIRECTORY)
  return container.resolve<GroupDirectory>(GROUPS_DIRECTORY).seasonsOf(scope, ids, em)
}

/** The label of a group's age category (`ageCategoryEntryId` of the directory), or null without one (#2027). */
export async function ageCategoryLabel(
  container: AwilixContainer,
  scope: TrainingScope,
  entryId: string | null,
  em?: EntityManager,
): Promise<string | null> {
  if (!entryId) return null
  assertRegistered(container, GROUPS_DIRECTORY)
  const facts = await container.resolve<GroupDirectory>(GROUPS_DIRECTORY).ageCategories(scope, [entryId], em)
  return facts.get(entryId)?.name ?? null
}

/** `club_core`'s directory token (`CLUB_CORE_DIRECTORY` in `club_core/di.ts`). */
const CLUB_CORE_DIRECTORY = 'clubCoreDirectory'

/** Whether the section exists in the club (an unknown or another club's id answers false; #2027). */
export async function sectionExists(
  container: AwilixContainer,
  scope: TrainingScope,
  sectionId: string,
  em?: EntityManager,
): Promise<boolean> {
  assertRegistered(container, CLUB_CORE_DIRECTORY)
  const sections = await container.resolve<ClubCoreDirectory>(CLUB_CORE_DIRECTORY).findSections(scope, [sectionId], em)
  return sections.has(sectionId)
}

/**
 * The discipline of a section of the club (any-discipline spec REQ-AD04), or null for no section or an unknown one: a
 * saved exercise takes its outline's section's discipline (exercise library spec *Domain Vocabulary*; #1690).
 */
export async function sectionDiscipline(
  container: AwilixContainer,
  scope: TrainingScope,
  sectionId: string | null | undefined,
  em?: EntityManager,
): Promise<string | null> {
  if (!sectionId) return null
  assertRegistered(container, CLUB_CORE_DIRECTORY)
  const sections = await container.resolve<ClubCoreDirectory>(CLUB_CORE_DIRECTORY).findSections(scope, [sectionId], em)
  return sections.get(sectionId)?.discipline ?? null
}
