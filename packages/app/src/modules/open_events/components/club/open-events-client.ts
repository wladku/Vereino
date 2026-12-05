// The HTTP side of the organiser's open event pages (open tournaments spec M-OE1, M-OE2, P-OE1; #1111): the member
// profile (`GET /api/people/me`, the query key `people`'s pages use), the list of the club events the caller
// organises, one event's sign-up settings and their save (`PUT`, with the `updatedAt` it was read with), and the
// sessionless public sign-up block. Every call answers an outcome instead of throwing for an answer of the API; only a
// failed read throws (react-query shows its error state). Authorization stays on the routes and commands.
import { useQuery } from '@tanstack/react-query'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { isCalendarDate, isLocalTime, zonedInstant } from '@vereino/core'
import type { OpenEventSaveInput } from '../../data/validators'
import type { CategoryKind, PartnerClub } from '../../lib/setup'
import type {
  CategoryView,
  EventListItem,
  OpenEventDetail,
  PublicBoard,
  PublicBoardCategory,
} from '../../services/views'

export type {
  CategoryKind,
  CategoryView,
  EventListItem,
  OpenEventDetail,
  PartnerClub,
  PublicBoard,
  PublicBoardCategory,
}

// --- Paths ---

export const CLUB_OPEN_EVENTS_HREF = '/club/open-events'

export const openEventSetupHref = (clubEventId: string): string =>
  `${CLUB_OPEN_EVENTS_HREF}/${encodeURIComponent(clubEventId)}/setup`

const EVENTS_API = '/api/open_events/events'

const eventApi = (clubEventId: string): string => `${EVENTS_API}/${encodeURIComponent(clubEventId)}`

// --- The member profile (the frame) ---

export type ClubProfile = {
  person: { id: string; firstName: string; lastName: string }
  wards: { personId: string; firstName: string; lastName: string }[]
  contexts: string[]
  locale: string
  club: {
    shortName: string | null
    /** The club's full name: the member header shows it when there is no short name (#1152). */
    name?: string | null
    defaultLocale: string
    timezone: string
    logoUrl: string | null
    accent: { color: string; foreground: '#000000' | '#ffffff' } | null
  }
  paymentsVisible: boolean
  /** The club has volunteer duties on: the member bar lists Duties behind More only then (#1181). */
  dutiesEnabled?: boolean
}

export type ClubProfileLoad = { status: 'ok'; profile: ClubProfile } | { status: 'not_linked' }

/** The query key of `people`'s member pages: the same entry, the same `{ status, profile }` shape. */
export const MEMBER_PROFILE_QUERY_KEY = ['people-me'] as const

export function useClubProfile() {
  return useQuery({
    queryKey: MEMBER_PROFILE_QUERY_KEY,
    queryFn: async (): Promise<ClubProfileLoad> => {
      const call = await apiCall<ClubProfile>('/api/people/me')
      if (call.status === 404) return { status: 'not_linked' }
      if (!call.ok || !call.result) throw new Error(String(call.status))
      return { status: 'ok', profile: call.result }
    },
  })
}

// --- M-OE1: the list ---

export const OPEN_EVENTS_QUERY_KEY = 'open-events-list'

export type EventList = { items: EventListItem[]; total: number; page: number; pageSize: number; totalPages: number }

export function useOpenEvents() {
  return useQuery({
    queryKey: [OPEN_EVENTS_QUERY_KEY],
    queryFn: async (): Promise<EventList> => {
      const call = await apiCall<EventList>(`${EVENTS_API}?pageSize=100`)
      if (!call.ok || !call.result || !Array.isArray(call.result.items)) throw new Error(String(call.status))
      return call.result
    },
  })
}

/** The status word of a list card: `cancelled` wins, then whether sign-up is set up and switched on. */
export type EventSignupStatus = 'on' | 'off' | 'none' | 'cancelled'

export function eventSignupStatus(item: Pick<EventListItem, 'status' | 'openEvent'>): EventSignupStatus {
  if (item.status === 'cancelled') return 'cancelled'
  if (!item.openEvent) return 'none'
  return item.openEvent.signupEnabled ? 'on' : 'off'
}

// --- M-OE2: one event's sign-up settings ---

export const OPEN_EVENT_QUERY_KEY = 'open-event-detail'

export type OpenEventLoad = { status: 'ok'; detail: OpenEventDetail } | { status: 'not_found' }

export const openEventQueryKey = (clubEventId: string) => [OPEN_EVENT_QUERY_KEY, clubEventId] as const

export function useOpenEvent(clubEventId: string) {
  return useQuery({
    queryKey: openEventQueryKey(clubEventId),
    // The form holds unsaved edits: only an explicit reload or a save replaces the loaded settings.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: Number.POSITIVE_INFINITY,
    queryFn: async (): Promise<OpenEventLoad> => {
      const call = await apiCall<OpenEventDetail>(eventApi(clubEventId))
      if (call.status === 404) return { status: 'not_found' }
      if (!call.ok || !call.result) throw new Error(String(call.status))
      return { status: 'ok', detail: call.result }
    },
  })
}

/** The body of `PUT /api/open_events/events/{clubEventId}`: the save schema without the id from the path. */
export type OpenEventSaveBody = Omit<OpenEventSaveInput, 'clubEventId' | 'organizerPersonIds'> & {
  organizerPersonIds?: string[]
}

export type SaveOutcome =
  | { status: 'ok'; detail: OpenEventDetail }
  | { status: 'conflict' }
  | { status: 'not_found' }
  /** A refused save: the business code (or null for a structural refusal) and the fields the API named. */
  | { status: 'invalid'; code: string | null; fields: string[] }
  | { status: 'error' }

type ErrorBody = { code?: unknown; field?: unknown; fieldErrors?: unknown; details?: unknown }

/** The fields an error body names: `fieldErrors` keys, `field`, and the paths of a structural (zod) refusal. */
export function errorFields(body: ErrorBody | null): string[] {
  if (!body) return []
  const fields = new Set<string>()
  if (body.fieldErrors && typeof body.fieldErrors === 'object') {
    for (const key of Object.keys(body.fieldErrors)) fields.add(key)
  }
  if (typeof body.field === 'string') fields.add(body.field)
  if (Array.isArray(body.details)) {
    for (const issue of body.details) {
      const path = (issue as { path?: unknown } | null)?.path
      if (Array.isArray(path) && path.length > 0) fields.add(path.map(String).join('.'))
    }
  }
  return [...fields]
}

export async function saveOpenEvent(clubEventId: string, body: OpenEventSaveBody): Promise<SaveOutcome> {
  let call
  try {
    call = await apiCall<OpenEventDetail & ErrorBody>(eventApi(clubEventId), {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    return { status: 'error' }
  }
  const result = call.result
  const code = typeof result?.code === 'string' ? result.code : null
  if (call.ok && result?.clubEvent) return { status: 'ok', detail: result }
  if (call.status === 409 && code === 'optimistic_lock_conflict') return { status: 'conflict' }
  if (call.status === 404) return { status: 'not_found' }
  if (call.status === 400 || call.status === 409 || call.status === 422) {
    return { status: 'invalid', code, fields: errorFields(result) }
  }
  return { status: 'error' }
}

// --- P-OE1: the public sign-up block ---

/** A guest has no session: a 401 or 403 is an answer, never a reason to redirect to the staff sign-in. */
const GUEST_HEADERS = { 'x-om-unauthorized-redirect': '0', 'x-om-forbidden-redirect': '0' }

/** The block, or null when the event shows none (404: no sign-up, not public, unknown). */
export function usePublicBoard(clubSlug: string, eventSlug: string) {
  return useQuery({
    queryKey: ['open-events-public-board', clubSlug, eventSlug],
    enabled: Boolean(clubSlug && eventSlug),
    retry: false,
    staleTime: 60_000,
    queryFn: async (): Promise<PublicBoard | null> => {
      const call = await apiCall<PublicBoard>(
        `/api/open_events/public/${encodeURIComponent(clubSlug)}/events/${encodeURIComponent(eventSlug)}/board`,
        { headers: GUEST_HEADERS },
      )
      if (call.status === 404) return null
      if (!call.ok || !call.result || !Array.isArray(call.result.categories)) throw new Error(String(call.status))
      return call.result
    },
  })
}

// --- Money and time ---

/** Minor units as money in the reader's language. */
export function moneyLabel(minor: number, currency: string, locale: string): string {
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(minor / 100)
  } catch {
    return `${(minor / 100).toFixed(2)} ${currency}`
  }
}

/** Minor units as the form's decimal text ("150", "12.50"); '' for none. */
export function moneyInput(minor: number | null | undefined): string {
  if (minor === null || minor === undefined) return ''
  return minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2)
}

/** The form's decimal text ("150", "12,50", "12.5") as minor units; null for blank, NaN for an unreadable amount. */
export function moneyMinor(text: string): number | null {
  const value = text.trim().replace(/\s+/g, '').replace(',', '.')
  if (!value) return null
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return Number.NaN
  return Math.round(Number(value) * 100)
}

/** The birth years of a category: "2016" or "2014–2016". */
export function birthYearsLabel(from: number, to: number): string {
  return from === to ? String(from) : `${String(from)}–${String(to)}`
}

/** An instant as a date and time in a zone. */
export function instantDateTimeLabel(value: string | null, locale: string, timeZone: string): string {
  if (!value) return ''
  const at = new Date(value)
  if (Number.isNaN(at.getTime())) return ''
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(at)
  } catch {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(at)
  }
}

/** The days of a club event in a zone: one date, or "from – to". */
export function eventDatesLabel(startsAt: string | null, endsAt: string | null, locale: string, timeZone: string) {
  if (!startsAt) return ''
  const start = new Date(startsAt)
  if (Number.isNaN(start.getTime())) return ''
  const format = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone })
  const end = endsAt ? new Date(endsAt) : null
  if (!end || Number.isNaN(end.getTime())) return format.format(start)
  const first = format.format(start)
  const last = format.format(end)
  return first === last ? first : `${first} – ${last}`
}

/** An instant as the club-zone wall date (`YYYY-MM-DD`) and time (`HH:MM`); empty texts when there is none. */
export function zonedWallTime(iso: string | null | undefined, timeZone: string): { date: string; time: string } {
  if (!iso) return { date: '', time: '' }
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return { date: '', time: '' }
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(at)
      .map((part) => [part.type, part.value]),
  )
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` }
}

/** A club-zone wall date and time as an ISO instant; null when either is not a valid value. */
export function zonedWallInstant(date: string, time: string, timeZone: string): string | null {
  if (!isCalendarDate(date) || !isLocalTime(time)) return null
  return zonedInstant(date, time, timeZone).toISOString()
}
