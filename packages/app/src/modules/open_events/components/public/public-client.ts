// Client pieces of the public sign-up pages of `open_events` (open tournaments spec P-OE2…P-OE4, DD-OE07; #1112): the
// form read, the club header of a page that knows only the slug, and the sessionless calls of the form, the
// confirmation page and the status page. The same shape as the section sign-up pages of `enrolment` (P-J2…P-J4): every
// call answers an outcome instead of throwing for an answer of the API; only a network failure throws. The response
// shapes are the server's own types. Tokens travel in the body, never in a URL the server logs.
import { useQuery } from '@tanstack/react-query'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import type { PublicClubFrame } from '../../../club_core/services/public-site'
import type { EntryStatus, PublicForm, PublicFormCategory } from '../../services/entry-views'
import type { FeeTier } from '../../lib/fees'
import { publicEntriesApi, publicEventApi } from '../../lib/paths'

export type { EntryStatus, PublicForm, PublicFormCategory }

/** The club header of the public pages (logo, name, navigation, links, accent). */
export type PublicOpenEventClub = PublicClubFrame['club']

/** A guest has no session: a 401 or 403 is an answer to show, never a reason to redirect to the staff sign-in. */
const GUEST_HEADERS = {
  'content-type': 'application/json',
  'x-om-unauthorized-redirect': '0',
  'x-om-forbidden-redirect': '0',
}

type CodedBody = { code?: unknown; error?: unknown; fieldErrors?: unknown; club?: unknown }

const codeOf = (body: CodedBody | null): string | null => (typeof body?.code === 'string' ? body.code : null)

/** The server's own (translated) message of a refusal, or null. */
const messageOf = (body: CodedBody | null): string | null =>
  typeof body?.error === 'string' && body.error.trim() ? body.error : null

function clubOf(body: CodedBody | null): PublicOpenEventClub | null {
  const club = body?.club
  return club && typeof club === 'object' ? (club as PublicOpenEventClub) : null
}

/** The seconds of a `Retry-After` header, or null when it does not name any. */
function retryAfterOf(response: Response): number | null {
  const value = Number(response.headers.get('Retry-After') ?? '')
  return Number.isFinite(value) && value > 0 ? Math.ceil(value) : null
}

function post(url: string, body: unknown) {
  return apiCall<CodedBody & Record<string, unknown>>(url, {
    method: 'POST',
    headers: GUEST_HEADERS,
    body: JSON.stringify(body),
  })
}

// --- The club header ---

/** The club's header for a page that knows only the slug (the public club page's read). */
export function usePublicClub(clubSlug: string, enabled = true) {
  return useQuery({
    queryKey: ['open-events-public-club', clubSlug],
    queryFn: async (): Promise<PublicOpenEventClub | null> => {
      const call = await apiCall<CodedBody>(`/api/club_core/public/${encodeURIComponent(clubSlug)}`, {
        headers: GUEST_HEADERS,
      })
      return clubOf(call.result)
    },
    retry: false,
    staleTime: 300_000,
    enabled: enabled && Boolean(clubSlug),
  })
}

// --- The form (P-OE2) ---

export type PublicFormLoad = { status: 'ok'; form: PublicForm } | { status: 'closed' }

export const publicFormQueryKey = (clubSlug: string, eventSlug: string) =>
  ['open-events-public-form', clubSlug, eventSlug] as const

async function loadPublicForm(clubSlug: string, eventSlug: string): Promise<PublicFormLoad> {
  const call = await apiCall<PublicForm & CodedBody>(`${publicEventApi(clubSlug, eventSlug)}/form`, {
    headers: GUEST_HEADERS,
  })
  if (call.ok && call.result && Array.isArray(call.result.categories)) return { status: 'ok', form: call.result }
  if (call.status === 404) return { status: 'closed' }
  throw new Error(`[internal] the sign-up form could not be read (${String(call.status)})`)
}

export function usePublicForm(clubSlug: string, eventSlug: string) {
  return useQuery({
    queryKey: publicFormQueryKey(clubSlug, eventSlug),
    queryFn: () => loadPublicForm(clubSlug, eventSlug),
    retry: false,
    staleTime: 60_000,
  })
}

type EntryCommon = {
  categoryId: string
  contactFirstName: string
  contactLastName: string
  email: string
  phone: string
  feeTierClaim: FeeTier
  partnerClubId: string | null
  note: string | null
  rulesAccepted: boolean
  privacyAcknowledged: boolean
  website: string
  locale: string
}

/** The body of `POST …/events/{eventSlug}/entries` (`entrySubmitSchema`): a team (BR-OE1) or a child (BR-OE2). */
export type EntryBody =
  | (EntryCommon & { kind: 'team'; teamName: string; clubName: string; playersCount: number })
  | (EntryCommon & {
      kind: 'individual'
      childFirstName: string
      childLastName: string
      birthYear: number
      childClubName: string | null
      guardianStatement: boolean
    })

export type SubmitOutcome =
  | { status: 'sent' }
  | { status: 'closed' }
  /**
   * `fields`: the field paths the API refused; `code`: the business code of a refusal; `message`: the server's own
   * (translated) text of it.
   */
  | { status: 'invalid'; code: string | null; fields: string[]; message: string | null }
  | { status: 'too_many'; retryAfter: number | null }
  | { status: 'failed' }

function fieldsOf(body: CodedBody | null): string[] {
  const fields = body?.fieldErrors
  return fields && typeof fields === 'object' ? Object.keys(fields) : []
}

/** Sends the entry without a session. Throws only when the network fails. */
export async function submitEntry(clubSlug: string, eventSlug: string, body: EntryBody): Promise<SubmitOutcome> {
  const call = await post(`${publicEventApi(clubSlug, eventSlug)}/entries`, body)
  if (call.ok) return { status: 'sent' }
  // A club whose pilot lapsed takes no new sign-ups (403 `club_unavailable`, #1233): shown as closed.
  if (call.status === 404 || codeOf(call.result) === 'club_unavailable') return { status: 'closed' }
  if (call.status === 422 || call.status === 400) {
    return {
      status: 'invalid',
      code: codeOf(call.result),
      fields: fieldsOf(call.result),
      message: messageOf(call.result),
    }
  }
  if (call.status === 429) return { status: 'too_many', retryAfter: retryAfterOf(call.response) }
  return { status: 'failed' }
}

export type UniformOutcome =
  { status: 'sent' } | { status: 'too_many'; retryAfter: number | null } | { status: 'failed' }

async function uniform(url: string, email: string): Promise<UniformOutcome> {
  const call = await post(url, { email: email.trim() })
  if (call.ok) return { status: 'sent' }
  if (call.status === 429) return { status: 'too_many', retryAfter: retryAfterOf(call.response) }
  return { status: 'failed' }
}

/** "Send again" after the form: a uniform 202 whether or not the address is known. */
export function resendConfirmation(clubSlug: string, email: string): Promise<UniformOutcome> {
  return uniform(`${publicEntriesApi(clubSlug)}/resend-confirmation`, email)
}

/** "Send me a new link" on an expired status link: a uniform 202. */
export function requestNewLink(clubSlug: string, email: string): Promise<UniformOutcome> {
  return uniform(`${publicEntriesApi(clubSlug)}/resend-link`, email)
}

// --- The confirmation (P-OE3) ---

export type ConfirmOutcome =
  | { status: 'confirmed'; state: 'new' | 'waiting'; waitingNumber: number | null }
  | { status: 'used' }
  | { status: 'expired' }
  /** The deadline passed before the confirmation (`signup_closed_confirm`); the entry is gone. */
  | { status: 'closed' }
  | { status: 'too_many'; retryAfter: number | null }
  /** The club's pilot lapsed: it takes no new person's data (403 `club_unavailable`, #1233). */
  | { status: 'unavailable' }
  | { status: 'failed' }

/** Spends the e-mailed token, sent in the body (never in a URL the server logs). */
export async function confirmEntry(clubSlug: string, token: string): Promise<ConfirmOutcome> {
  const call = await post(`${publicEntriesApi(clubSlug)}/confirm`, { token })
  const result = call.result
  if (call.ok && result && (result.state === 'new' || result.state === 'waiting')) {
    return {
      status: 'confirmed',
      state: result.state,
      waitingNumber: typeof result.waitingNumber === 'number' ? result.waitingNumber : null,
    }
  }
  const code = codeOf(result)
  if (call.status === 410 && code === 'token_link_used') return { status: 'used' }
  if (call.status === 410 && code === 'signup_closed_confirm') return { status: 'closed' }
  if (call.status === 410 || call.status === 400 || call.status === 404) return { status: 'expired' }
  if (call.status === 429) return { status: 'too_many', retryAfter: retryAfterOf(call.response) }
  if (code === 'club_unavailable') return { status: 'unavailable' }
  return { status: 'failed' }
}

// --- The status page (P-OE4) ---

export type StatusLoad = { status: 'ok'; view: EntryStatus } | { status: 'expired' }

export const statusQueryKey = (clubSlug: string, token: string) =>
  ['open-events-public-status', clubSlug, token] as const

/** Reads the entry behind a status link (read only, spends nothing). */
export async function loadStatus(clubSlug: string, token: string): Promise<StatusLoad> {
  if (!token) return { status: 'expired' }
  const call = await post(`${publicEntriesApi(clubSlug)}/status`, { token })
  if (call.ok && call.result && typeof call.result.state === 'string') {
    return { status: 'ok', view: call.result as unknown as EntryStatus }
  }
  if (call.status === 410 || call.status === 400 || call.status === 404) return { status: 'expired' }
  throw new Error(`[internal] the entry status could not be read (${String(call.status)})`)
}

export function useEntryStatus(clubSlug: string, token: string) {
  return useQuery({
    queryKey: statusQueryKey(clubSlug, token),
    queryFn: () => loadStatus(clubSlug, token),
    retry: false,
  })
}

export type WithdrawOutcome =
  | { status: 'withdrawn' }
  /** `entry_state_conflict` or `event_started`, with the server's own text. */
  | { status: 'conflict'; message: string | null }
  | { status: 'expired' }
  | { status: 'too_many'; retryAfter: number | null }
  | { status: 'failed' }

export async function withdrawEntry(clubSlug: string, token: string): Promise<WithdrawOutcome> {
  const call = await post(`${publicEntriesApi(clubSlug)}/withdraw`, { token })
  if (call.ok) return { status: 'withdrawn' }
  if (call.status === 409) return { status: 'conflict', message: messageOf(call.result) }
  if (call.status === 410 || call.status === 400 || call.status === 404) return { status: 'expired' }
  if (call.status === 429) return { status: 'too_many', retryAfter: retryAfterOf(call.response) }
  return { status: 'failed' }
}

// --- Formatting ---

/** "18 November 2026" for an instant, in the reader's locale. */
export function formatInstantDate(instant: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(instant))
}
