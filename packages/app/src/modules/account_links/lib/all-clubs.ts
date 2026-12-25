// Pure rules of "All clubs" (guardian account spec phase 3, J-GA04, BR-GA9, DD-GA08; #1141): the modules that may
// contribute and their DI tokens, the date window of the combined calendar, the shape every contributor's answer is
// checked against (anything else is dropped, so one module cannot put another club's data or a foreign link into the
// page), the merged agenda, and the count of things to do. No I/O.
import { addCalendarDays, calendarDaysBetween, isCalendarDate, type CalendarDate } from '@vereino/core'
import { returnPathOf } from './rules'

/**
 * The modules whose contributor `account_links` calls, in the order their actions are listed (`club_documents`:
 * participation declarations spec phase 2, REQ-PD12; #1698).
 */
export const ALL_CLUBS_MODULES = ['people', 'activities', 'payments', 'communication', 'club_documents'] as const
export type AllClubsModule = (typeof ALL_CLUBS_MODULES)[number]

/** The optional DI token of a module's contributor (DD-GA08), e.g. `account_links.allClubs.payments`. */
export function allClubsContributorToken(module: AllClubsModule): string {
  return `account_links.allClubs.${module}`
}

/** The part of the platform RBAC service the grant check of one club uses (structural, so this file stays pure). */
export type CurrentGrantReader<Em> = {
  userHasAllFeaturesWithEntityManager(
    em: Em,
    userId: string,
    required: string[],
    scope: { tenantId: string; organizationId: string },
  ): Promise<boolean>
}

/**
 * Whether one club's user holds every feature in that club (BR-GA9), read from that club's current grants: the
 * platform's uncached check on the entity manager it is given, never a cached ACL.
 */
export function holdsCurrentGrant<Em>(
  rbac: CurrentGrantReader<Em>,
  em: Em,
  userId: string,
  features: readonly string[],
  scope: { tenantId: string; organizationId: string },
): Promise<boolean> {
  return rbac.userHasAllFeaturesWithEntityManager(em, userId, [...features], scope)
}

/** What needs action, per kind (each module contributes its own kinds; the page words them). */
export const ACTION_KINDS = [
  'consents_missing',
  'attendance_undeclared',
  'charges_open',
  'messages_unread',
  'documents_unconfirmed',
] as const
export type ActionKind = (typeof ACTION_KINDS)[number]

/** One thing to do in one club, as a contributor answers it. */
export type AllClubsAction = {
  kind: ActionKind
  /** How many: sessions, charges, threads, wards. Always at least 1. */
  count: number
  /** A short text the module formats itself (an amount), or null. */
  detail: string | null
  /** The nearest date that matters (a due date, `YYYY-MM-DD`), or null. */
  dueDate: CalendarDate | null
  /** The page that handles it, in its own club (a `/club/...` path). */
  path: string
}

/** One session of the combined agenda, as a contributor answers it. */
export type AllClubsCalendarEntry = {
  occurrenceId: string
  title: string
  startsAt: string
  endsAt: string
  /** The club's time zone: the page shows the time there and names the zone when it differs from the device's. */
  timezone: string
  /** The first names of the people the session concerns (the caller, the wards), joined for display. */
  personFirstName: string | null
  cancelled: boolean
  path: string
}

/** The days the page asks for by default: today and the next 13 days. */
export const ALL_CLUBS_DEFAULT_DAYS = 14

/** The longest window a caller may ask for (*API*: `from`, `to` ≤ 31 days). */
export const ALL_CLUBS_MAX_DAYS = 31

/** At most this many sessions are answered; the page shows two weeks, so the cap only stops a runaway answer. */
export const ALL_CLUBS_MAX_ENTRIES = 300

export type AllClubsWindow = { from: CalendarDate; to: CalendarDate }

/**
 * The window of `GET all/calendar`: `from` defaults to `today`, `to` to 13 days after `from`; null (the route answers
 * 400) for a date that is not `YYYY-MM-DD`, `to` before `from`, or more than 31 days.
 */
export function allClubsWindow(
  query: { from?: string | null; to?: string | null },
  today: CalendarDate,
): AllClubsWindow | null {
  const from = query.from || today
  if (!isCalendarDate(from)) return null
  const to = query.to || addCalendarDays(from, ALL_CLUBS_DEFAULT_DAYS - 1)
  if (!isCalendarDate(to)) return null
  const days = calendarDaysBetween(from, to) + 1
  return days >= 1 && days <= ALL_CLUBS_MAX_DAYS ? { from, to } : null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function shortText(value: unknown, max: number): string | null {
  return typeof value === 'string' && value.trim() !== '' && value.length <= max ? value : null
}

/** A `/club/...` path a switch may carry (`returnPathOf`), or null. */
function clubPath(value: unknown): string | null {
  const checked = returnPathOf(value)
  return checked.ok ? checked.path : null
}

/** A contributor's action when it has the expected shape, else null (dropped). */
export function actionOf(value: unknown): AllClubsAction | null {
  if (!isRecord(value)) return null
  const kind = ACTION_KINDS.find((candidate) => candidate === value.kind)
  const count = value.count
  const path = clubPath(value.path)
  if (!kind || typeof count !== 'number' || !Number.isInteger(count) || count < 1 || !path) return null
  const dueDate = typeof value.dueDate === 'string' && isCalendarDate(value.dueDate) ? value.dueDate : null
  return { kind, count, detail: shortText(value.detail, 40), dueDate, path }
}

function instant(value: unknown): string | null {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : null
}

/** A contributor's session when it has the expected shape, else null (dropped). */
export function calendarEntryOf(value: unknown): AllClubsCalendarEntry | null {
  if (!isRecord(value)) return null
  const occurrenceId = shortText(value.occurrenceId, 64)
  const title = shortText(value.title, 200)
  const startsAt = instant(value.startsAt)
  const endsAt = instant(value.endsAt)
  const timezone = shortText(value.timezone, 64)
  const path = clubPath(value.path)
  if (!occurrenceId || !title || !startsAt || !endsAt || !timezone || !path) return null
  return {
    occurrenceId,
    title,
    startsAt,
    endsAt,
    timezone,
    personFirstName: shortText(value.personFirstName, 200),
    cancelled: value.cancelled === true,
    path,
  }
}

/** The checked items of an answer: a non-array answers nothing. */
export function checkedList<T>(value: unknown, check: (item: unknown) => T | null): T[] {
  if (!Array.isArray(value)) return []
  return value.map(check).filter((item): item is T => item !== null)
}

/** The combined agenda: every club's sessions by start, then club, capped at `ALL_CLUBS_MAX_ENTRIES`. */
export function mergeAgenda<T extends { startsAt: string; clubShortName: string; occurrenceId: string }>(
  entries: readonly T[],
): T[] {
  return [...entries]
    .sort(
      (a, b) =>
        a.startsAt.localeCompare(b.startsAt) ||
        a.clubShortName.localeCompare(b.clubShortName) ||
        a.occurrenceId.localeCompare(b.occurrenceId),
    )
    .slice(0, ALL_CLUBS_MAX_ENTRIES)
}

/** The things to do of the clubs a person is not in right now (the Today tile and the switcher's dots). */
export function pendingCount(
  clubs: ReadonlyArray<{ current: boolean; items: ReadonlyArray<{ count: number }> }>,
): number {
  return clubs
    .filter((club) => !club.current)
    .reduce((sum, club) => sum + club.items.reduce((total, item) => total + item.count, 0), 0)
}
