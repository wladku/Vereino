// Shared pieces of the `groups` routes: the grant kinds each read allows, their column maps, list-item serializers and
// OpenAPI schemas. Lists filter with `scopeWhere` and the detail route guards with `assertInScope` on the same kinds,
// so a list and a detail agree by construction (foundation spec P-03).
import { z } from 'zod'
import type { GrantKind, ScopeColumnMap, ScopeMatchOptions } from '@vereino/core'
import type { GroupMembership } from '../data/entities'
import type { GroupSummary } from '../services/groups-read'

/**
 * Who reads a group and its roster (club spec *Users, Permissions, and Scope*): a coach or an assistant of the group
 * (`coached_group_ids`), the coordinator of its section, the club administrator. Least-privileged first, so a
 * coordinator who also coaches the group reads it as `coach` (DD-F08).
 */
export const GROUP_READ_KINDS: readonly GrantKind[] = ['coach', 'coordinator', 'club_admin']

/** `groups_groups` columns of the query engine (snake_case). */
export const GROUP_LIST_COLUMNS: ScopeColumnMap = { sectionId: 'section_id', groupId: 'id' }

/** `Group` entity properties, for the ORM read of the groups a caller may see (`services/groups-read.ts`). */
export const GROUP_ENTITY_COLUMNS: ScopeColumnMap = { sectionId: 'sectionId', groupId: 'id' }

/**
 * Seasons and external teams are club-wide dictionaries: everyone who works with groups (a coach, a coordinator, the
 * club administrator) reads all of them; the club administrator and every coordinator write them
 * (`commands/shared.ts`).
 */
export const DICTIONARY_READ_KINDS: readonly GrantKind[] = ['coach', 'coordinator', 'club_admin']
export const DICTIONARY_COLUMNS: ScopeColumnMap = {}
export const DICTIONARY_READ_OPTIONS: ScopeMatchOptions = { clubWideKinds: ['coach', 'coordinator'] }

/**
 * The entity ids of the lists (query engine, encryption maps). The query engine resolves the table through the ORM
 * class name (`<module>:<snake_case class>`), so a membership is `groups:group_membership` (class `GroupMembership`).
 */
export const GROUP_ENTITY_ID = 'groups:group'
export const MEMBERSHIP_ENTITY_ID = 'groups:group_membership'
export const SEASON_ENTITY_ID = 'groups:season'
export const EXTERNAL_TEAM_LIST_ENTITY_ID = 'groups:external_team'

type Row = Record<string, unknown>

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null)
const bool = (value: unknown): boolean => value === true || value === 't' || value === 'true'
const int = (value: unknown): number | null => {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN
  return Number.isInteger(parsed) ? parsed : null
}

function iso(value: unknown): string | null {
  let date: Date | null = null
  if (value instanceof Date) date = value
  else if (typeof value === 'string' || typeof value === 'number') date = new Date(value)
  return date && !Number.isNaN(date.getTime()) ? date.toISOString() : null
}

/** A calendar date column (`date`) as `YYYY-MM-DD`; the driver may hand back a string or a Date at midnight UTC. */
function calendarDate(value: unknown): string | null {
  if (typeof value === 'string') return value.slice(0, 10)
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10)
  return null
}

export function groupListItem(row: Row) {
  return {
    id: String(row.id),
    sectionId: text(row.section_id),
    name: text(row.name),
    kind: text(row.kind),
    ageCategoryEntryId: text(row.age_category_entry_id),
    levelEntryId: text(row.level_entry_id),
    league: text(row.league),
    seasonId: text(row.season_id),
    description: text(row.description),
    isActive: bool(row.is_active),
    isPublic: bool(row.is_public),
    publicDescription: text(row.public_description),
    publicConditions: text(row.public_conditions),
    ageFrom: int(row.age_from),
    ageTo: int(row.age_to),
    levelLabel: text(row.level_label),
    placesLimit: int(row.places_limit),
    acceptsApplications: bool(row.accepts_applications),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  }
}

export type GroupListItem = ReturnType<typeof groupListItem> & {
  sectionName?: string | null
  sectionDiscipline?: string | null
  ageCategoryName?: string | null
  levelName?: string | null
  seasonName?: string | null
  coaches?: { personId: string; firstName: string; lastName: string }[]
  participantCount?: number
  medicalsToRenew?: number | null
}

export function membershipListItem(row: Row) {
  return {
    id: String(row.id),
    groupId: text(row.group_id),
    personId: text(row.person_id),
    role: text(row.role),
    validFrom: calendarDate(row.valid_from),
    validTo: calendarDate(row.valid_to),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  }
}

export type MembershipListItem = ReturnType<typeof membershipListItem> & {
  person?: { firstName: string; lastName: string; age: number | null } | null
  group?: GroupSummary | null
}

/** A membership entity as the action routes return it. */
export function membershipView(row: GroupMembership) {
  return {
    id: row.id,
    groupId: row.groupId,
    personId: row.personId,
    role: row.role,
    validFrom: row.validFrom,
    validTo: row.validTo ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export function seasonListItem(row: Row) {
  return {
    id: String(row.id),
    name: text(row.name),
    startsOn: calendarDate(row.starts_on),
    endsOn: calendarDate(row.ends_on),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  }
}

export function externalTeamListItem(row: Row) {
  return {
    id: String(row.id),
    name: text(row.name),
    clubName: text(row.club_name),
    institutionId: text(row.institution_id),
    contact: text(row.contact),
    notes: text(row.notes),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  }
}

export const errorSchema = z.object({ error: z.string(), code: z.string().optional() }).loose()

export const updateResponseSchema = z.object({
  ok: z.literal(true),
  id: z.uuid(),
  updatedAt: z.string(),
  actingRole: z.string(),
})

export const groupListItemSchema = z.object({
  id: z.uuid(),
  sectionId: z.string().nullable(),
  sectionName: z.string().nullable().optional().describe('The name of the `club_core` section.'),
  sectionDiscipline: z
    .string()
    .nullable()
    .optional()
    .describe('The discipline of the section (`football`, `swimming`, `other`; any-discipline spec REQ-AD07).'),
  name: z.string().nullable(),
  kind: z.string().nullable(),
  ageCategoryEntryId: z
    .string()
    .nullable()
    .describe('Team only: an entry of the club’s age category dictionary (`dictionaries`).'),
  ageCategoryName: z
    .string()
    .nullable()
    .optional()
    .describe('The label of the age category entry; null when the entry was removed from the dictionary.'),
  levelEntryId: z
    .string()
    .nullable()
    .describe(
      'An entry of the level dictionary of the section’s discipline (`groups.levels.<discipline>`, `GET /api/groups/options/levels`); any group kind.',
    ),
  levelName: z
    .string()
    .nullable()
    .optional()
    .describe('The label of the level entry; null when the entry was removed from the dictionary.'),
  league: z.string().nullable(),
  seasonId: z.string().nullable(),
  seasonName: z.string().nullable().optional(),
  description: z.string().nullable(),
  isActive: z.boolean(),
  isPublic: z.boolean().describe("Shown on the section's public page (#91, DD-29)."),
  publicDescription: z.string().nullable(),
  publicConditions: z.string().nullable(),
  ageFrom: z.number().int().nullable(),
  ageTo: z.number().int().nullable(),
  levelLabel: z.string().nullable().describe('The free-text level label, kept next to the level entry.'),
  placesLimit: z
    .number()
    .int()
    .nullable()
    .describe('The limit of participant places (1–500); null = no limit. Binds online applications only.'),
  acceptsApplications: z
    .boolean()
    .describe("Whether the section's sign-up form offers the group (it must also be public and active)."),
  createdAt: z.string().nullable(),
  updatedAt: z.string().nullable(),
})

/** A list row also carries the group's roster summary on the club day (E06-S08 #90). */
export const groupListRowSchema = groupListItemSchema.extend({
  coaches: z
    .array(z.object({ personId: z.uuid(), firstName: z.string(), lastName: z.string() }))
    .optional()
    .describe('The persons with an active `coach` or `assistant` membership, coaches first.'),
  participantCount: z
    .number()
    .int()
    .optional()
    .describe('The number of distinct persons with an active `participant` membership; ended ones do not count.'),
  medicalsToRenew: z
    .number()
    .int()
    .nullable()
    .optional()
    .describe(
      "Only with `includeMedicals=true` (M-23, #1575): for a team, the number of its active participants the caller may read whose medical certificate status is red (missing, unreadable, passed) or orange (under a month left), read through `people.medicalStatus`; a coordinator's or coach's read is logged (ids only). Null for a class group, without the `people` module or without `people.medical.view`.",
    ),
})

export const groupDetailSchema = groupListItemSchema.extend({
  participantCount: z
    .number()
    .int()
    .describe(
      'The number of distinct persons with an active `participant` membership on the club day; the roster shows it against `placesLimit`.',
    ),
  actingRole: z.string().describe('The role the caller reads the group as: `coach`, `coordinator` or `club_admin`.'),
})

export const membershipListItemSchema = z.object({
  id: z.uuid(),
  groupId: z.string().nullable(),
  personId: z.string().nullable(),
  person: z
    .object({
      firstName: z.string(),
      lastName: z.string(),
      age: z.number().int().nullable().describe('Completed years on the club day; null without a birth date.'),
    })
    .nullable()
    .optional()
    .describe('The name and age of the `people` person.'),
  group: z
    .object({ name: z.string(), kind: z.string(), sectionId: z.string(), sectionName: z.string().nullable() })
    .nullable()
    .optional()
    .describe("The group's name and kind and its section's name."),
  role: z.string().nullable(),
  validFrom: z.string().nullable(),
  validTo: z.string().nullable(),
  createdAt: z.string().nullable(),
  updatedAt: z.string().nullable(),
})

export const seasonListItemSchema = z.object({
  id: z.uuid(),
  name: z.string().nullable(),
  startsOn: z.string().nullable(),
  endsOn: z.string().nullable(),
  createdAt: z.string().nullable(),
  updatedAt: z.string().nullable(),
})

export const externalTeamListItemSchema = z.object({
  id: z.uuid(),
  name: z.string().nullable(),
  clubName: z.string().nullable(),
  institutionId: z.string().nullable(),
  contact: z.string().nullable(),
  notes: z.string().nullable(),
  createdAt: z.string().nullable(),
  updatedAt: z.string().nullable(),
})
