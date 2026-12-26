'use client'
// The member client of `lifts` (parent lifts spec M-P1…M-P4; #922; the staff reads of M-P5 and the counts, #923): the
// session view, my lifts, and the writes. Every write answers `{ ok, code, message }` so a sheet can show the coded
// refusal (409 seats full, passenger taken, closed, notice required, version conflict) next to its fields.
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { grantedFromFeatureCheck, grantsFeature } from '@vereino/ui'
import type { Direction } from '../lib/rules'

export const LIFTS_QUERY_KEY = 'lifts-session'
export const MY_LIFTS_QUERY_KEY = 'lifts-my'

export type OfferView = {
  id: string
  direction: Direction
  driverName: string
  driverKind: string
  seats: number
  freeSeats: number
  pickupPlace: string
  pickupTime: string
  note: string | null
  mine: boolean
  updatedAt: string
}

export type RequestView = {
  id: string
  direction: Direction
  requesterName: string
  passengers: string[]
  pickupPlace: string
  message: string | null
  status: string
  audience: string
  mine: boolean
  targetOfferId: string | null
  proposedOfferId: string | null
  updatedAt: string
}

export type DecisionView = {
  requestId: string
  kind: 'answer_request' | 'answer_proposal' | 'choose_driver' | 'confirm_change'
  direction: Direction
  occurrenceId: string
  updatedAt: string
}

export type LiftView = {
  requestId: string
  occurrenceId: string
  direction: Direction
  role: 'driver' | 'family' | 'passenger'
  driverName: string
  passengers: string[]
  pickupPlace: string
  pickupTime: string
  counterpartName: string | null
  counterpartPhone: string | null
  needsConfirmation: boolean
  myConfirmationNeeded: boolean
  status: string
  updatedAt: string
}

export type SessionLifts = {
  session: { id: string; startAt: string; closed: boolean; cancelled: boolean; place: string | null }
  role: { staff: boolean; minor: boolean }
  consent: { granted: boolean }
  noticeAcknowledged: boolean
  noticeVersion: string
  directions: Record<Direction, { freeSeats: number }>
  offers: OfferView[]
  openRequests: RequestView[]
  decisions: DecisionView[]
  myLifts: LiftView[]
  myWardsOnRoster: Array<{ personId: string; name: string; busy: Direction[] }>
}

export type MyLifts = {
  items: Array<
    LiftView & { session: { id: string; activityName: string | null; startAt: string; place: string | null } }
  >
  decisionsWaiting: number
  total: number
}

/** A read that renders nothing when lifts do not apply (off, unknown session, not eligible, no feature). */
export type Load<T> = { status: 'ok'; data: T } | { status: 'hidden' }

export async function fetchSessionLifts(occurrenceId: string): Promise<Load<SessionLifts>> {
  const call = await apiCall<SessionLifts>(`/api/lifts/occurrences/${encodeURIComponent(occurrenceId)}`)
  if (call.status === 401 || call.status === 403 || call.status === 404) return { status: 'hidden' }
  if (!call.ok || !call.result) throw new Error(String(call.status))
  return { status: 'ok', data: call.result }
}

export async function fetchMyLifts(summary: boolean): Promise<Load<MyLifts>> {
  const call = await apiCall<MyLifts>(`/api/lifts/my${summary ? '?summary=today' : ''}`)
  if (call.status === 401 || call.status === 403 || call.status === 404) return { status: 'hidden' }
  if (!call.ok || !call.result) throw new Error(String(call.status))
  return { status: 'ok', data: call.result }
}

export type WriteOutcome = { ok: true } | { ok: false; status: number; code: string | null; message: string | null }

async function write(path: string, method: 'POST' | 'PUT', body: Record<string, unknown>): Promise<WriteOutcome> {
  const call = await apiCall<{ error?: string; code?: string }>(path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (call.ok) return { ok: true }
  return {
    ok: false,
    status: call.status,
    code: typeof call.result?.code === 'string' ? call.result.code : null,
    message: typeof call.result?.error === 'string' ? call.result.error : null,
  }
}

export function acknowledgeNotice(version: string): Promise<WriteOutcome> {
  return write('/api/lifts/notice', 'POST', { version })
}

export type OfferInput = {
  occurrenceId: string
  direction: Direction | 'both'
  seats: number
  pickupPlace: string
  pickupTime: string
  note: string | null
  returnPickupPlace?: string
  returnPickupTime?: string
}

export function createOffer(input: OfferInput): Promise<WriteOutcome> {
  return write('/api/lifts/offers', 'POST', input)
}

export function updateOffer(
  id: string,
  input: Partial<Omit<OfferInput, 'occurrenceId' | 'direction'>> & { updatedAt: string },
) {
  return write(`/api/lifts/offers/${encodeURIComponent(id)}`, 'PUT', input)
}

export function withdrawOffer(id: string, updatedAt: string): Promise<WriteOutcome> {
  return write(`/api/lifts/offers/${encodeURIComponent(id)}/withdraw`, 'POST', { updatedAt })
}

export type RequestInput = {
  occurrenceId: string
  direction: Direction
  passengerPersonIds: string[]
  pickupPlace: string
  message: string | null
  targetOfferId: string | null
}

export function createRequest(input: RequestInput): Promise<WriteOutcome> {
  return write('/api/lifts/requests', 'POST', input)
}

export type RequestAction =
  'accept' | 'decline' | 'accept-proposal' | 'decline-proposal' | 'withdraw' | 'end' | 'confirm'

export function requestAction(id: string, action: RequestAction, updatedAt: string): Promise<WriteOutcome> {
  return write(`/api/lifts/requests/${encodeURIComponent(id)}/${action}`, 'POST', { updatedAt })
}

export function proposeLift(
  id: string,
  body: {
    offerId?: string
    newOffer?: { seats: number; pickupPlace: string; pickupTime: string; note: string | null }
  },
  updatedAt: string,
): Promise<WriteOutcome> {
  return write(`/api/lifts/requests/${encodeURIComponent(id)}/propose`, 'POST', { ...body, updatedAt })
}

export function sendRequest(id: string, targetOfferId: string | null, updatedAt: string): Promise<WriteOutcome> {
  return write(`/api/lifts/requests/${encodeURIComponent(id)}/send`, 'POST', { targetOfferId, updatedAt })
}

export const PROFILE_HREF = '/club/profile'

export function sessionHref(occurrenceId: string): string {
  return `/club/occurrences/${encodeURIComponent(occurrenceId)}`
}

// --- The staff reads (parent lifts spec M-P5, REQ-LF14, REQ-LF15; #923) ---

export const TRANSPORT_QUERY_KEY = 'lifts-transport'
export const TRANSPORT_COUNTS_QUERY_KEY = 'lifts-transport-counts'
export const TRANSPORT_FEATURE_QUERY_KEY = 'lifts-transport-feature'
export const TRANSPORT_FEATURE = 'lifts.transport.view'

export type TransportDirection = {
  cars: Array<{
    offerId: string
    driverName: string
    driverKind: string
    seats: number
    freeSeats: number
    pickupTime: string
    passengers: Array<{ name: string; needsConfirmation: boolean }>
  }>
  withoutLift: string[]
  openRequests: Array<{ requestId: string; requesterName: string; passengers: string[]; status: string }>
}

export type Transport = {
  session: { id: string; startAt: string; closed: boolean; cancelled: boolean }
  attendance: { present: number; unanswered: string[] }
  directions: Record<Direction, TransportDirection>
}

export type TransportCount = {
  occurrenceId: string
  withoutLift: { to: number; from: number; children: number }
  unanswered: number
}

/**
 * Whether the caller has `lifts.transport.view`: the platform feature check runs before any staff read, so a caller
 * without it makes no call the route refuses (lesson `club-spot-widgets-hide-themselves-when-refused`). A failed check
 * (network error, 5xx) throws, so the query retries it instead of hiding the section for good (#2015).
 */
export async function canViewTransport(): Promise<boolean> {
  const check = await apiCall<{ granted?: unknown[] }>('/api/auth/feature-check', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ features: [TRANSPORT_FEATURE] }),
  })
  return grantsFeature(grantedFromFeatureCheck(check), TRANSPORT_FEATURE)
}

export async function fetchTransport(occurrenceId: string): Promise<Load<Transport>> {
  const call = await apiCall<Transport>(`/api/lifts/occurrences/${encodeURIComponent(occurrenceId)}/transport`, {
    headers: { 'x-om-forbidden-redirect': '0' },
  })
  if (call.status === 401 || call.status === 403 || call.status === 404) return { status: 'hidden' }
  if (!call.ok || !call.result) throw new Error(String(call.status))
  return { status: 'ok', data: call.result }
}

/** One batch for every staff card of a list (the ids sorted, so every card shares the query). */
export async function fetchTransportCounts(occurrenceIds: readonly string[]): Promise<TransportCount[]> {
  const call = await apiCall<{ items: TransportCount[] }>(
    `/api/lifts/transport/counts?occurrenceIds=${encodeURIComponent(occurrenceIds.join(','))}`,
    { headers: { 'x-om-forbidden-redirect': '0' } },
  )
  if (!call.ok || !call.result) return []
  return call.result.items
}
