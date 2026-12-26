// Small client-side helpers shared by the `groups` backend pages: row types as the API returns them, links, names,
// periods and text normalization. Authorization stays on the routes and commands.
import type { CrudFieldOption } from '@open-mercato/ui/backend/CrudForm'
import type { DataTableProps } from '@open-mercato/ui/backend/DataTable'
import { readApiResultOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import { fetchCrudList } from '@open-mercato/ui/backend/utils/crud'
import type { useT } from '@open-mercato/shared/lib/i18n/context'
import { periodStatus, type PeriodStatus } from '../lib/groups-rules'

export type Translate = ReturnType<typeof useT>

/**
 * The request init for a read whose page renders its own 403 state ("denied", "not your session"): without it the
 * platform `apiFetch` throws `ForbiddenError` on every 403 before the caller's `status === 403` branch runs (lesson
 * `apifetch-403-throws-before-page-branch`).
 */
export const OWN_FORBIDDEN_STATE: RequestInit = { headers: { 'x-om-forbidden-redirect': '0' } }

/** The column definitions `DataTable` takes for rows of type `T`. */
export type TableColumns<T extends object> = DataTableProps<T>['columns']

export const GROUPS_HREF = '/backend/groups/groups'
export const SEASONS_HREF = '/backend/groups/seasons'
export const EXTERNAL_TEAMS_HREF = '/backend/groups/external-teams'
export const AGE_CATEGORIES_HREF = '/backend/groups/age-categories'
/** The platform dictionaries page, where the club administrator edits the age categories (REQ-019, #266). */
export const DICTIONARIES_HREF = '/backend/config/dictionaries'

/**
 * The activities list filtered to a group (`activities` reads `?groupId=`, parity spec REQ-A02, #266). `groups` does not
 * require `activities`; callers show the link only to users with `activities.view`.
 */
export function groupActivitiesHref(groupId: string): string {
  return `/backend/activities/activities?groupId=${encodeURIComponent(groupId)}`
}

/** The fixture import of `activities` for a team, team preselected (fixture import spec phase 1, #1853). */
export function groupFixturesHref(groupId: string): string {
  return `/club/fixtures?groupId=${encodeURIComponent(groupId)}`
}

export type GroupRow = {
  id: string
  sectionId: string | null
  sectionName?: string | null
  name: string | null
  kind: string | null
  ageCategoryEntryId: string | null
  ageCategoryName?: string | null
  /** The level entry of the section's discipline (#1502). */
  levelEntryId?: string | null
  levelName?: string | null
  league: string | null
  seasonId: string | null
  seasonName?: string | null
  description: string | null
  isActive: boolean
  /** The public fields (#91, DD-29). */
  isPublic?: boolean
  publicDescription?: string | null
  publicConditions?: string | null
  ageFrom?: number | null
  ageTo?: number | null
  levelLabel?: string | null
  /** The sign-up fields (sign-up form spec REQ-J01). */
  placesLimit?: number | null
  acceptsApplications?: boolean
  createdAt: string | null
  updatedAt: string | null
}

/** A row of `GET /api/groups/groups`: the group with its coaches and active participants (E06-S08 #90). */
export type GroupListRow = GroupRow & {
  coaches?: { personId: string; firstName: string; lastName: string }[]
  participantCount?: number
  /** With `includeMedicals=true` (M-23, #1575): a team's medicals to renew, null when unknown or a class group. */
  medicalsToRenew?: number | null
}

/**
 * The group's place in the club as the phone shows it (M-23, #1551): section, age category, level and league, each only
 * when set — a group without the team fields shows its section alone.
 */
export function groupClassParts(
  group: Pick<GroupRow, 'sectionName' | 'ageCategoryName' | 'levelName' | 'league'>,
): string[] {
  return [group.sectionName, group.ageCategoryName, group.levelName, group.league?.trim()].filter(
    (part): part is string => Boolean(part),
  )
}

/** `GET /api/groups/groups/{id}`: the group with the role the caller reads it as. */
export type GroupDetail = GroupRow & { actingRole: string; participantCount?: number }

export type MembershipRow = {
  id: string
  groupId: string | null
  personId: string | null
  person?: { firstName: string; lastName: string; age?: number | null } | null
  group?: { name: string; kind: string; sectionId: string; sectionName: string | null } | null
  role: string | null
  validFrom: string | null
  validTo: string | null
  createdAt: string | null
  updatedAt: string | null
}

export type SeasonRow = {
  id: string
  name: string | null
  startsOn: string | null
  endsOn: string | null
  createdAt: string | null
  updatedAt: string | null
}

export type ExternalTeamRow = {
  id: string
  name: string | null
  clubName: string | null
  institutionId: string | null
  contact: string | null
  notes: string | null
  createdAt: string | null
  updatedAt: string | null
}

/** The person record (B-10) a roster name links to. */
export function personHref(personId: string): string {
  return `/backend/people/persons/${personId}`
}

/** The club's sections (`club_core`), by name: the group form's section field and the list's section filter. */
export async function sectionOptions(): Promise<CrudFieldOption[]> {
  const data = await fetchCrudList<{ id: string; name: string | null }>('club_core/sections', {
    pageSize: 100,
    sortField: 'name',
    sortDir: 'asc',
  })
  return data.items.map((item) => ({ value: item.id, label: item.name ?? item.id }))
}

/** The seasons, the latest first: the group form's season field and the list's season filter. */
export async function seasonOptions(): Promise<CrudFieldOption[]> {
  const data = await fetchCrudList<SeasonRow>('groups/seasons', {
    pageSize: 100,
    sortField: 'startsOn',
    sortDir: 'desc',
  })
  return data.items.map((item) => ({ value: item.id, label: item.name ?? item.id }))
}

/**
 * The club's age categories (`GET /api/groups/options/age-categories`, the `dictionaries` dictionary the club
 * administrator edits), in the dictionary's order: the group form's age category field and the list's filter.
 */
export async function ageCategoryOptions(): Promise<CrudFieldOption[]> {
  const data = await readApiResultOrThrow<{ items?: { id: string; label: string }[] }>(
    '/api/groups/options/age-categories',
  )
  return (data.items ?? []).map((item) => ({ value: item.id, label: item.label }))
}

const tolerantLoaders = new WeakMap<() => Promise<CrudFieldOption[]>, () => Promise<CrudFieldOption[]>>()

/** An option loader that offers nothing instead of failing (a coach may not read the club's sections). */
// Open Mercato 0.11.0 `CrudForm` keeps a field's loaded options only while its `loadOptions` is the function it loaded
// them with, so the wrapper of one loader is made once and reused across renders (#1930).
export function tolerant(load: () => Promise<CrudFieldOption[]>): () => Promise<CrudFieldOption[]> {
  const known = tolerantLoaders.get(load)
  if (known) return known
  const wrapped = async () => {
    try {
      return await load()
    } catch {
      return []
    }
  }
  tolerantLoaders.set(load, wrapped)
  return wrapped
}

/** A trimmed text field value, or null when blank (explicit clearing, S6.3). */
export function textOrNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

export function personName(person: { firstName?: string | null; lastName?: string | null } | null | undefined): string {
  return [person?.firstName, person?.lastName].filter(Boolean).join(' ')
}

/** The period status of a roster row on `today` (the server decides with the club zone). */
export function rowStatus(row: Pick<MembershipRow, 'validFrom' | 'validTo'>, today: string): PeriodStatus {
  if (!row.validFrom) return 'active'
  return periodStatus({ validFrom: row.validFrom, validTo: row.validTo }, today)
}

export function periodLabel(t: Translate, validFrom: string | null, validTo: string | null): string {
  if (!validFrom) return t('groups.common.empty')
  return validTo
    ? t('groups.common.period.closed', { from: validFrom, to: validTo })
    : t('groups.common.period.open', { from: validFrom })
}

/** The kind label: "team" or "class group". */
/** "2 medicals to renew" in the reader's plural form (M-23, #1551, #1575). */
export function medicalsToRenewText(t: Translate, locale: string, count: number): string {
  const form = new Intl.PluralRules(locale).select(count)
  const plural = form === 'one' || form === 'few' || form === 'many' ? form : 'other'
  return t(`groups.club.medical.toRenew.${plural}`, { count })
}

export function kindLabel(t: Translate, kind: string | null): string {
  return kind ? t(`groups.groups.kind.${kind}`) : t('groups.common.empty')
}

/** The role label follows the kind: a class group's coach is an "instructor" (club spec glossary *Coach*). */
export function roleLabel(t: Translate, role: string | null, kind: string | null): string {
  if (!role) return t('groups.common.empty')
  if (kind === 'class_group' && role !== 'participant') return t(`groups.memberships.role.class_group.${role}`)
  return t(`groups.memberships.role.${role}`)
}
