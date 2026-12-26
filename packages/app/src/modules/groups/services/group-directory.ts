// `groups.directory` (club spec *Architecture*: modules that require `groups` reach its records through DI, never
// through its entities): the groups of one organization by id, a group's roster on a club-zone date and external
// teams by id — for `activities` (an activity's group and section, the people a cancelled session concerns, a
// tournament's invited teams; #31), and a group's level name and age category with its upper age bound (#1632, #1648). Callers have
// already authorized the records that carry these ids.
import type { EntityManager } from '@mikro-orm/postgresql'
import { normalizeTeamName, type CalendarDate } from '@vereino/core'
import { AgeCategoryRange, ExternalTeam, Group, GroupMembership, Season } from '../data/entities'
import {
  GROUP_DIRECTORY_FIELDS,
  ageCategoryFacts,
  groupDirectoryEntry,
  type AgeCategoryFact,
  type GroupDirectoryEntry,
} from '../lib/group-directory'
import { COACHING_ROLES, type MembershipRole } from '../lib/groups-rules'
import { ageCategoryEntries } from './age-categories'
import type { GroupsScope } from './directory'

export type { AgeCategoryFact, GroupDirectoryEntry }

export type RosterEntry = { personId: string; role: MembershipRole }

/** An external team: its name and the club it plays for (club events spec REQ-T04: the visiting teams of a part). */
export type ExternalTeamDirectoryEntry = { id: string; name: string; clubName?: string | null }
/** An external team found by name: its id, its name as stored and that name's normalized form. */
export type ExternalTeamNameMatch = { id: string; name: string; normalizedName: string }

/** A membership of one person as the member calendar reads it (#32): the group, the role and the period. */
export type MembershipPeriod = {
  /** The membership's id (the leave settlement of a course names the membership that ended; #1492). */
  id: string
  personId: string
  groupId: string
  role: MembershipRole
  validFrom: CalendarDate
  validTo: CalendarDate | null
}

/** A `participant` membership period of a group (attendance statistics, E51 #1687): open when `validTo` is null. */
export type GroupParticipantPeriod = {
  groupId: string
  personId: string
  validFrom: CalendarDate
  validTo: CalendarDate | null
}

/** A group's `groups` season range (attendance statistics, E51 #1687). */
export type GroupSeasonRange = { seasonId: string; startsOn: CalendarDate; endsOn: CalendarDate }

export type GroupParticipantPeriods = {
  periods: GroupParticipantPeriod[]
  /** Per group id asked for and found: its live season, or null without one. */
  seasons: Map<string, GroupSeasonRange | null>
}

/**
 * When a `coach` or `assistant` membership was recorded and from which day it runs (the coach milestones of a club's
 * first steps, #1950), with the scope it was read in. Deleted memberships included; no group id or name.
 */
export type LeaderMembershipStart = {
  tenantId: string
  organizationId: string
  personId: string
  validFrom: CalendarDate
  createdAt: Date
}

export type GroupDirectory = {
  /** The live groups of the organization among `ids`, by id. */
  findGroups(scope: GroupsScope, ids: readonly string[], em?: EntityManager): Promise<Map<string, GroupDirectoryEntry>>
  /** The live memberships of a group active on `date` (any role), one entry per person and role. */
  rosterOn(scope: GroupsScope, groupId: string, date: CalendarDate, em?: EntityManager): Promise<RosterEntry[]>
  /**
   * The live memberships of `personIds` whose period overlaps the inclusive window of club-zone dates (the member
   * calendar: a person's groups across every section, #32); the caller checks each session date against the period.
   */
  membershipsOf(
    scope: GroupsScope,
    personIds: readonly string[],
    window: { from: CalendarDate; to: CalendarDate },
    em?: EntityManager,
  ): Promise<MembershipPeriod[]>
  /**
   * The live `participant` memberships of `groupIds` whose period overlaps the inclusive window of club-zone dates, and
   * each found group's live season range (attendance statistics, spec Q-ST12, E51 #1687). A group of another club or
   * a removed one is missing from `seasons` and has no periods.
   */
  participantPeriodsOf(
    scope: GroupsScope,
    groupIds: readonly string[],
    window: { from: CalendarDate; to: CalendarDate },
    em?: EntityManager,
  ): Promise<GroupParticipantPeriods>
  /**
   * Per group id asked for and found (live, of the club): its live season range, or null without one — the default
   * window of a team's season plan (season plan and inspection pack spec *Season plan week*; #2027).
   */
  seasonsOf(
    scope: GroupsScope,
    groupIds: readonly string[],
    em?: EntityManager,
  ): Promise<Map<string, GroupSeasonRange | null>>
  /**
   * The live active groups of the organization, by name: all of them (`filter` null), or those in `sectionIds` or
   * among `groupIds` — the targets an author may address (foundation III `AudiencePicker`, #35). The caller derives
   * the filter from the author's grants. `{ sectionIds: [sectionId] }` is one section's groups, each with its level
   * name and age category (a section coordinator's planning, #1648); a section of another club returns nothing.
   */
  listGroups(
    scope: GroupsScope,
    filter: { sectionIds?: readonly string[]; groupIds?: readonly string[] } | null,
    em?: EntityManager,
  ): Promise<GroupDirectoryEntry[]>
  /**
   * The persons who lead any group on `date` — a live `coach` or `assistant` membership active that day (the coach
   * picker of the activity wizard, #93). Ids only.
   */
  leaderIdsOn(scope: GroupsScope, date: CalendarDate, em?: EntityManager): Promise<string[]>
  /**
   * Every `coach` or `assistant` membership the organization ever recorded, deleted ones included: the person, the
   * first day and the creation time (the coach milestones of a club's first steps, #1950).
   */
  leaderMembershipStarts(scope: GroupsScope, em?: EntityManager): Promise<LeaderMembershipStart[]>
  /**
   * The persons with a live `participant` membership of any group active on `date` (the participant sign-ins of the
   * operator usage statistics, #1396). Ids only.
   */
  participantIdsOn(scope: GroupsScope, date: CalendarDate, em?: EntityManager): Promise<string[]>
  /**
   * The live, active groups marked `is_public` in `sectionIds`, by name (#91): the groups the public schedule of
   * `activities` may show. The caller passes only public sections (`club_core` decides that).
   */
  publicGroups(scope: GroupsScope, sectionIds: readonly string[], em?: EntityManager): Promise<GroupDirectoryEntry[]>
  /** The live external teams of the organization among `ids`, by id. */
  findExternalTeams(
    scope: GroupsScope,
    ids: readonly string[],
    em?: EntityManager,
  ): Promise<Map<string, ExternalTeamDirectoryEntry>>
  /**
   * The club's live external teams whose name matches one of `names` in `normalizeTeamName` form (letter case,
   * diacritics, punctuation and spacing ignored; fixture import spec REQ-FI04, #1853), by normalized name. Several
   * teams with one normalized name give the oldest (`created_at`, then `id`). Ids and names only.
   */
  findExternalTeamsByNames(
    scope: GroupsScope,
    names: readonly string[],
    em?: EntityManager,
  ): Promise<Map<string, ExternalTeamNameMatch>>
  /**
   * The club's age categories among `entryIds` (a group's `ageCategoryEntryId`), by entry id (#1632): each entry's name
   * and the upper bound of its "U" range (`maxAge`, null for an open range or none). An entry of another club or a
   * removed one is missing from the answer.
   */
  ageCategories(
    scope: GroupsScope,
    entryIds: readonly string[],
    em?: EntityManager,
  ): Promise<Map<string, AgeCategoryFact>>
}

export async function findGroups(
  em: EntityManager,
  scope: GroupsScope,
  ids: readonly string[],
): Promise<Map<string, GroupDirectoryEntry>> {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return new Map()
  const rows = await em.find(
    Group,
    { id: { $in: unique }, ...scope, deletedAt: null },
    { fields: [...GROUP_DIRECTORY_FIELDS] },
  )
  return new Map(rows.map((row) => [row.id, groupDirectoryEntry(row)]))
}

export async function rosterOn(
  em: EntityManager,
  scope: GroupsScope,
  groupId: string,
  date: CalendarDate,
): Promise<RosterEntry[]> {
  const rows = await em.find(
    GroupMembership,
    {
      ...scope,
      groupId,
      deletedAt: null,
      validFrom: { $lte: date },
      $or: [{ validTo: null }, { validTo: { $gte: date } }],
    },
    { fields: ['id', 'personId', 'role'] },
  )
  const seen = new Set<string>()
  const roster: RosterEntry[] = []
  for (const row of rows) {
    const key = `${row.personId}:${row.role}`
    if (seen.has(key)) continue
    seen.add(key)
    roster.push({ personId: row.personId, role: row.role })
  }
  return roster
}

export async function membershipsOf(
  em: EntityManager,
  scope: GroupsScope,
  personIds: readonly string[],
  window: { from: CalendarDate; to: CalendarDate },
): Promise<MembershipPeriod[]> {
  const unique = [...new Set(personIds)]
  if (unique.length === 0) return []
  const rows = await em.find(
    GroupMembership,
    {
      ...scope,
      personId: { $in: unique },
      deletedAt: null,
      validFrom: { $lte: window.to },
      $or: [{ validTo: null }, { validTo: { $gte: window.from } }],
    },
    { fields: ['id', 'personId', 'groupId', 'role', 'validFrom', 'validTo'] },
  )
  return rows.map((row) => ({
    id: row.id,
    personId: row.personId,
    groupId: row.groupId,
    role: row.role,
    validFrom: row.validFrom,
    validTo: row.validTo ?? null,
  }))
}

export async function seasonsOf(
  em: EntityManager,
  scope: GroupsScope,
  groupIds: readonly string[],
): Promise<Map<string, GroupSeasonRange | null>> {
  const unique = [...new Set(groupIds)]
  const seasons = new Map<string, GroupSeasonRange | null>()
  if (unique.length === 0) return seasons
  const groups = await em.find(
    Group,
    { ...scope, id: { $in: unique }, deletedAt: null },
    { fields: ['id', 'seasonId'] },
  )
  const seasonIds = [...new Set(groups.flatMap((group) => (group.seasonId ? [group.seasonId] : [])))]
  const seasonRows =
    seasonIds.length > 0
      ? await em.find(
          Season,
          { ...scope, id: { $in: seasonIds }, deletedAt: null },
          { fields: ['id', 'startsOn', 'endsOn'] },
        )
      : []
  const seasonById = new Map(seasonRows.map((row) => [row.id, row]))
  for (const group of groups) {
    const season = group.seasonId ? seasonById.get(group.seasonId) : undefined
    seasons.set(group.id, season ? { seasonId: season.id, startsOn: season.startsOn, endsOn: season.endsOn } : null)
  }
  return seasons
}

export async function participantPeriodsOf(
  em: EntityManager,
  scope: GroupsScope,
  groupIds: readonly string[],
  window: { from: CalendarDate; to: CalendarDate },
): Promise<GroupParticipantPeriods> {
  const unique = [...new Set(groupIds)]
  if (unique.length === 0) return { periods: [], seasons: new Map() }
  const seasons = await seasonsOf(em, scope, unique)
  const found = [...seasons.keys()]
  if (found.length === 0) return { periods: [], seasons }
  const rows = await em.find(
    GroupMembership,
    {
      ...scope,
      groupId: { $in: found },
      role: 'participant',
      deletedAt: null,
      validFrom: { $lte: window.to },
      $or: [{ validTo: null }, { validTo: { $gte: window.from } }],
    },
    { fields: ['id', 'groupId', 'personId', 'validFrom', 'validTo'] },
  )
  return {
    periods: rows.map((row) => ({
      groupId: row.groupId,
      personId: row.personId,
      validFrom: row.validFrom,
      validTo: row.validTo ?? null,
    })),
    seasons,
  }
}

export async function listGroups(
  em: EntityManager,
  scope: GroupsScope,
  filter: { sectionIds?: readonly string[]; groupIds?: readonly string[] } | null,
): Promise<GroupDirectoryEntry[]> {
  const or: Array<Record<string, unknown>> = []
  if (filter?.sectionIds && filter.sectionIds.length > 0) or.push({ sectionId: { $in: [...filter.sectionIds] } })
  if (filter?.groupIds && filter.groupIds.length > 0) or.push({ id: { $in: [...filter.groupIds] } })
  if (filter && or.length === 0) return []
  const rows = await em.find(
    Group,
    { ...scope, deletedAt: null, isActive: true, ...(or.length > 0 ? { $or: or } : {}) },
    { fields: [...GROUP_DIRECTORY_FIELDS], orderBy: { name: 'asc' }, limit: 500 },
  )
  return rows.map(groupDirectoryEntry)
}

export async function publicGroups(
  em: EntityManager,
  scope: GroupsScope,
  sectionIds: readonly string[],
): Promise<GroupDirectoryEntry[]> {
  const unique = [...new Set(sectionIds)]
  if (unique.length === 0) return []
  const rows = await em.find(
    Group,
    { ...scope, sectionId: { $in: unique }, isPublic: true, isActive: true, deletedAt: null },
    { fields: [...GROUP_DIRECTORY_FIELDS], orderBy: { name: 'asc', id: 'asc' } },
  )
  return rows.map(groupDirectoryEntry)
}

export async function leaderIdsOn(em: EntityManager, scope: GroupsScope, date: CalendarDate): Promise<string[]> {
  return memberIdsOn(em, scope, date, COACHING_ROLES)
}

export async function leaderMembershipStarts(em: EntityManager, scope: GroupsScope): Promise<LeaderMembershipStart[]> {
  const rows = await em.find(
    GroupMembership,
    { tenantId: scope.tenantId, organizationId: scope.organizationId, role: { $in: [...COACHING_ROLES] } },
    { fields: ['id', 'tenantId', 'organizationId', 'personId', 'validFrom', 'createdAt'] },
  )
  return rows.map((row) => ({
    tenantId: row.tenantId,
    organizationId: row.organizationId,
    personId: row.personId,
    validFrom: row.validFrom,
    createdAt: row.createdAt,
  }))
}

export async function participantIdsOn(em: EntityManager, scope: GroupsScope, date: CalendarDate): Promise<string[]> {
  return memberIdsOn(em, scope, date, ['participant'])
}

/** The persons with a live membership in one of `roles` active on `date`, unique. */
async function memberIdsOn(
  em: EntityManager,
  scope: GroupsScope,
  date: CalendarDate,
  roles: readonly MembershipRole[],
): Promise<string[]> {
  const rows = await em.find(
    GroupMembership,
    {
      ...scope,
      deletedAt: null,
      role: { $in: [...roles] },
      validFrom: { $lte: date },
      $or: [{ validTo: null }, { validTo: { $gte: date } }],
    },
    { fields: ['id', 'personId'] },
  )
  return [...new Set(rows.map((row) => row.personId))]
}

export async function findExternalTeams(
  em: EntityManager,
  scope: GroupsScope,
  ids: readonly string[],
): Promise<Map<string, ExternalTeamDirectoryEntry>> {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return new Map()
  const rows = await em.find(
    ExternalTeam,
    { id: { $in: unique }, ...scope, deletedAt: null },
    { fields: ['id', 'name', 'clubName'] },
  )
  return new Map(rows.map((row) => [row.id, { id: row.id, name: row.name, clubName: row.clubName ?? null }]))
}

export async function findExternalTeamsByNames(
  em: EntityManager,
  scope: GroupsScope,
  names: readonly string[],
): Promise<Map<string, ExternalTeamNameMatch>> {
  const wanted = new Set(names.map(normalizeTeamName).filter(Boolean))
  if (wanted.size === 0) return new Map()
  // The name is not encrypted, but its normalized form has no column: the club's teams are read and matched here
  // (a club keeps tens of opponents, not thousands).
  const rows = await em.find(
    ExternalTeam,
    { ...scope, deletedAt: null },
    { fields: ['id', 'name', 'createdAt'], orderBy: { createdAt: 'asc', id: 'asc' } },
  )
  const found = new Map<string, ExternalTeamNameMatch>()
  for (const row of rows) {
    const normalizedName = normalizeTeamName(row.name)
    if (wanted.has(normalizedName) && !found.has(normalizedName)) {
      found.set(normalizedName, { id: row.id, name: row.name, normalizedName })
    }
  }
  return found
}

export async function ageCategories(
  em: EntityManager,
  scope: GroupsScope,
  entryIds: readonly string[],
): Promise<Map<string, AgeCategoryFact>> {
  const entries = await ageCategoryEntries(em, scope, entryIds)
  if (entries.length === 0) return new Map()
  const ranges = await em.find(
    AgeCategoryRange,
    { ...scope, entryId: { $in: entries.map((entry) => entry.id) }, deletedAt: null },
    { fields: ['id', 'entryId', 'uTo'] },
  )
  return ageCategoryFacts(entries, ranges)
}

export function createGroupDirectory(getEm: () => EntityManager): GroupDirectory {
  return {
    findGroups: (scope, ids, em) => findGroups(em ?? getEm().fork(), scope, ids),
    rosterOn: (scope, groupId, date, em) => rosterOn(em ?? getEm().fork(), scope, groupId, date),
    membershipsOf: (scope, personIds, window, em) => membershipsOf(em ?? getEm().fork(), scope, personIds, window),
    participantPeriodsOf: (scope, groupIds, window, em) =>
      participantPeriodsOf(em ?? getEm().fork(), scope, groupIds, window),
    seasonsOf: (scope, groupIds, em) => seasonsOf(em ?? getEm().fork(), scope, groupIds),
    listGroups: (scope, filter, em) => listGroups(em ?? getEm().fork(), scope, filter),
    leaderIdsOn: (scope, date, em) => leaderIdsOn(em ?? getEm().fork(), scope, date),
    leaderMembershipStarts: (scope, em) => leaderMembershipStarts(em ?? getEm().fork(), scope),
    participantIdsOn: (scope, date, em) => participantIdsOn(em ?? getEm().fork(), scope, date),
    publicGroups: (scope, sectionIds, em) => publicGroups(em ?? getEm().fork(), scope, sectionIds),
    findExternalTeams: (scope, ids, em) => findExternalTeams(em ?? getEm().fork(), scope, ids),
    findExternalTeamsByNames: (scope, names, em) => findExternalTeamsByNames(em ?? getEm().fork(), scope, names),
    ageCategories: (scope, entryIds, em) => ageCategories(em ?? getEm().fork(), scope, entryIds),
  }
}
