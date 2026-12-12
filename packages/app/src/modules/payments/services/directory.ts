// The records of the modules `payments` requires (payments spec *Architecture*: `payments` → `activities`, `groups`,
// `people`, `club_core`), read through their DI services, never through their entities: groups and rosters
// (`groups.directory`), activities and sessions (`activities.scheduleDirectory`), persons and primary payers
// (`people.personDirectory`) and the club's day (`clubCoreSettings`). Every required module is enabled with
// `payments`, so a missing registration is a deployment error and fails closed.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { calendarDateInZone, type CalendarDate } from '@vereino/core'
import type {
  ClubCoreDirectory,
  InstitutionDirectoryEntry,
  SectionDirectoryEntry,
} from '../../club_core/services/directory'
import type { ClubCoreSettingsService } from '../../club_core/services/settings'
import type {
  ActivitiesScheduleDirectory,
  ScheduleActivityEntry,
  ScheduleOccurrenceEntry,
} from '../../activities/services/schedule-directory'
import type { PlannedSessionCount } from '../../activities/services/planned-session-count'
import type {
  GroupDirectory,
  GroupDirectoryEntry,
  MembershipPeriod,
  RosterEntry,
} from '../../groups/services/group-directory'
import type { PersonDirectory, PersonDirectoryEntry } from '../../people/services/person-directory'
import type { PayerFacts } from '../lib/manual-charges'

/** Tokens of the required modules' services (`activities/di.ts`, `groups/di.ts`, `people/di.ts`, `club_core/di.ts`). */
const ACTIVITIES_SCHEDULE_DIRECTORY = 'activities.scheduleDirectory'
const ACTIVITIES_PLANNED_SESSION_COUNT = 'activities.plannedSessionCount'
const CLUB_CORE_DIRECTORY = 'clubCoreDirectory'
const CLUB_CORE_SETTINGS = 'clubCoreSettings'
const GROUPS_DIRECTORY = 'groups.directory'
const PEOPLE_PERSON_DIRECTORY = 'people.personDirectory'

export type PaymentsScope = { tenantId: string; organizationId: string }

function assertRegistered(container: AwilixContainer, token: string): void {
  if (!container.hasRegistration(token)) throw new Error('[internal] payments requires the DI service ' + token)
}

function groupDirectory(container: AwilixContainer): GroupDirectory {
  assertRegistered(container, GROUPS_DIRECTORY)
  return container.resolve<GroupDirectory>(GROUPS_DIRECTORY)
}

function scheduleDirectory(container: AwilixContainer): ActivitiesScheduleDirectory {
  assertRegistered(container, ACTIVITIES_SCHEDULE_DIRECTORY)
  return container.resolve<ActivitiesScheduleDirectory>(ACTIVITIES_SCHEDULE_DIRECTORY)
}

function personDirectory(container: AwilixContainer): PersonDirectory {
  assertRegistered(container, PEOPLE_PERSON_DIRECTORY)
  return container.resolve<PersonDirectory>(PEOPLE_PERSON_DIRECTORY)
}

function settingsService(container: AwilixContainer): ClubCoreSettingsService {
  assertRegistered(container, CLUB_CORE_SETTINGS)
  return container.resolve<ClubCoreSettingsService>(CLUB_CORE_SETTINGS)
}

function clubDirectory(container: AwilixContainer): ClubCoreDirectory {
  assertRegistered(container, CLUB_CORE_DIRECTORY)
  return container.resolve<ClubCoreDirectory>(CLUB_CORE_DIRECTORY)
}

/** The live sections of the club among `ids` (an order campaign's section, #115). */
export function findSections(
  container: AwilixContainer,
  scope: PaymentsScope,
  ids: readonly string[],
  em?: EntityManager,
): Promise<Map<string, SectionDirectoryEntry>> {
  return clubDirectory(container).findSections(scope, ids, em)
}

/** The live active sections of the club, by name (the order campaign's section select, #245). */
export function listSections(
  container: AwilixContainer,
  scope: PaymentsScope,
  em?: EntityManager,
): Promise<SectionDirectoryEntry[]> {
  return clubDirectory(container).listSections(scope, null, em)
}

/** The live institutions of the club among `ids` by id, names only (a rental charge's payer and payee, #291). */
export function findInstitutions(
  container: AwilixContainer,
  scope: PaymentsScope,
  ids: readonly string[],
  em?: EntityManager,
): Promise<Map<string, InstitutionDirectoryEntry>> {
  return clubDirectory(container).findInstitutions(scope, ids, em)
}

export function findGroups(
  container: AwilixContainer,
  scope: PaymentsScope,
  ids: readonly string[],
  em?: EntityManager,
): Promise<Map<string, GroupDirectoryEntry>> {
  return groupDirectory(container).findGroups(scope, ids, em)
}

/**
 * The live active groups by name: all of them (`filter` null) or those in `sectionIds` or among `groupIds` — the
 * groups of "My groups' payments" (#117), the filter derived from the caller's grants.
 */
export function listGroups(
  container: AwilixContainer,
  scope: PaymentsScope,
  filter: { sectionIds?: readonly string[]; groupIds?: readonly string[] } | null,
  em?: EntityManager,
): Promise<GroupDirectoryEntry[]> {
  return groupDirectory(container).listGroups(scope, filter, em)
}

export function rosterOn(
  container: AwilixContainer,
  scope: PaymentsScope,
  groupId: string,
  date: CalendarDate,
  em?: EntityManager,
): Promise<RosterEntry[]> {
  return groupDirectory(container).rosterOn(scope, groupId, date, em)
}

/** The live memberships of `personIds` overlapping the inclusive window (a course participant's join day; #1489). */
export function membershipsOf(
  container: AwilixContainer,
  scope: PaymentsScope,
  personIds: readonly string[],
  window: { from: CalendarDate; to: CalendarDate },
  em?: EntityManager,
): Promise<MembershipPeriod[]> {
  return groupDirectory(container).membershipsOf(scope, personIds, window, em)
}

/** The public, active groups of the sections (`groups` alone decides what a public group is; #112). */
export function publicGroups(
  container: AwilixContainer,
  scope: PaymentsScope,
  sectionIds: readonly string[],
  em?: EntityManager,
): Promise<GroupDirectoryEntry[]> {
  return groupDirectory(container).publicGroups(scope, sectionIds, em)
}

export function findActivities(
  container: AwilixContainer,
  scope: PaymentsScope,
  ids: readonly string[],
  em?: EntityManager,
): Promise<Map<string, ScheduleActivityEntry>> {
  return scheduleDirectory(container).findActivities(scope, ids, em)
}

/** The live active activities of the club, by name (the fee form's activity select, #245). */
export function listActivities(
  container: AwilixContainer,
  scope: PaymentsScope,
  em?: EntityManager,
): Promise<ScheduleActivityEntry[]> {
  return scheduleDirectory(container).listActivities(scope, null, em)
}

/** The page size of `activities.scheduleDirectory.listOccurrences`: it returns at most this many sessions, by start. */
export const SCHEDULE_PAGE = 500

/**
 * Every live session of the given groups that starts inside the window. Read per group and paged past the schedule
 * directory's cap, so a per-session fee is never billed for fewer sessions than were held.
 */
export async function listOccurrences(
  container: AwilixContainer,
  scope: PaymentsScope,
  groupIds: readonly string[],
  window: { from: Date; to: Date },
  em?: EntityManager,
): Promise<ScheduleOccurrenceEntry[]> {
  const directory = scheduleDirectory(container)
  const sessions = new Map<string, ScheduleOccurrenceEntry>()
  for (const groupId of new Set(groupIds)) {
    let from = window.from
    for (;;) {
      const page = await directory.listOccurrences(scope, { groupIds: [groupId] }, { from, to: window.to }, em)
      for (const session of page) sessions.set(session.id, session)
      if (page.length < SCHEDULE_PAGE) break
      const last = page[page.length - 1].startAt
      // A full page of sessions starting at one instant cannot be paged by start; refuse rather than undercount.
      if (last.getTime() === from.getTime()) {
        throw new Error('[internal] payments cannot page the sessions of group ' + groupId)
      }
      from = last
    }
  }
  return [...sessions.values()]
}

/**
 * The planned, not cancelled sessions of a group in an inclusive window of club-zone dates, generated or still in its
 * series rules past the 16-week horizon (`activities.plannedSessionCount`; course fees spec DD-CF04, #1489).
 */
export function plannedSessionCount(
  container: AwilixContainer,
  scope: PaymentsScope,
  query: { groupId: string; from: CalendarDate; to: CalendarDate },
  em: EntityManager,
): Promise<number> {
  assertRegistered(container, ACTIVITIES_PLANNED_SESSION_COUNT)
  return container.resolve<PlannedSessionCount>(ACTIVITIES_PLANNED_SESSION_COUNT).count(scope, query, em)
}

export function findPersons(
  container: AwilixContainer,
  scope: PaymentsScope,
  ids: readonly string[],
  em?: EntityManager,
): Promise<Map<string, PersonDirectoryEntry>> {
  return personDirectory(container).findPersons(scope, ids, em)
}

/**
 * The persons holding the club administrator or the treasurer role on `date`, by role: the confirmers a sent cash
 * handover is announced to (`payments.cash.settle` holders through their roles; D-042, REQ-033a, #791).
 */
export async function handoverConfirmerRoles(
  container: AwilixContainer,
  scope: PaymentsScope,
  date: CalendarDate,
  em?: EntityManager,
): Promise<{ admins: string[]; treasurers: string[] }> {
  const directory = personDirectory(container)
  const [admins, treasurers] = await Promise.all([
    directory.roleHolderIdsOn(scope, 'club_admin', date, em),
    directory.roleHolderIdsOn(scope, 'treasurer', date, em),
  ])
  return { admins, treasurers }
}

/** The persons whose name matches every word of `term` (three letters or more), or null when none is long enough. */
export function searchPersonIds(
  container: AwilixContainer,
  scope: PaymentsScope,
  term: string,
): Promise<Set<string> | null> {
  return personDirectory(container).searchPersonIds(scope, term)
}

/** The guardians of each ward whose guardianship is active on `date` (the order reminder, #115). */
export function activeGuardians(
  container: AwilixContainer,
  scope: PaymentsScope,
  wardIds: readonly string[],
  date: CalendarDate,
  em?: EntityManager,
): Promise<Map<string, string[]>> {
  return personDirectory(container).activeGuardians(scope, wardIds, date, em)
}

export function primaryPayers(
  container: AwilixContainer,
  scope: PaymentsScope,
  wardIds: readonly string[],
  date: CalendarDate,
  em?: EntityManager,
): Promise<Map<string, string>> {
  return personDirectory(container).primaryPayers(scope, wardIds, date, em)
}

/**
 * The facts the payer rules read for the debtor `personId` on `today`: their active guardians, their primary payer and
 * their birth date. Null when the person is not a live person of the club.
 */
export async function payerFactsOf(
  container: AwilixContainer,
  scope: PaymentsScope,
  personId: string,
  today: CalendarDate,
  em?: EntityManager,
): Promise<PayerFacts | null> {
  const [guardians, payers] = await Promise.all([
    activeGuardians(container, scope, [personId], today, em),
    primaryPayers(container, scope, [personId], today, em),
  ])
  const guardianIds = guardians.get(personId) ?? []
  const primaryPayerId = payers.get(personId) ?? null
  // Only live persons count: a guardian whose person record was deleted pays nothing.
  const persons = await findPersons(
    container,
    scope,
    [personId, ...guardianIds, ...(primaryPayerId ? [primaryPayerId] : [])],
    em,
  )
  const debtor = persons.get(personId)
  if (!debtor) return null
  return {
    debtorId: personId,
    guardianIds: guardianIds.filter((id) => persons.has(id)),
    primaryPayerId: primaryPayerId && persons.has(primaryPayerId) ? primaryPayerId : null,
    debtorBirthDate: debtor.birthDate,
    today,
  }
}

/**
 * The club's settings zone and today's date in it. Read with `em` when given — a command's write transaction, so the
 * read runs on the connection it holds instead of waiting for a second pooled one (#549, #836).
 */
export async function clubClock(
  container: AwilixContainer,
  scope: PaymentsScope,
  now: Date = new Date(),
  em?: EntityManager,
): Promise<{ today: CalendarDate; timeZone: string }> {
  const settings = await settingsService(container).get(scope, em)
  const timeZone = settings.values.timezone
  return { today: calendarDateInZone(now, timeZone), timeZone }
}
