'use client'
// The client calls of `account_links` (guardian account spec *UI and Interaction Contracts*; #1139). Plain `apiCall`
// outside react-query, so a refusal never raises the platform's "Access denied" toast; each caller renders its own
// state from the status.
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import type { ClubAccent, VocabularyId } from '@vereino/core'
import { OWN_FORBIDDEN_HEADERS } from '@vereino/ui'

export const ACCOUNT_LINKS_API = '/api/account_links'

export type LinkedClub = {
  membershipId: string
  name: string
  shortName: string
  accent: ClubAccent | null
  address: string | null
  current: boolean
  /** The row's version, sent back by an unlink (phase 4). */
  updatedAt: string
  /** Phase 2 (#1140): whether that club's account has the same password as this one. */
  passwordSynced: boolean
  passwordSyncedAt: string | null
}

export type HandoffPeek = {
  purpose: 'link-request' | 'link' | 'switch' | 'merge'
  firstName: string | null
  clubName: string
  clubShortName: string
  hostClubName: string
  otherClubName: string | null
  signedIn: boolean
}

/** The merge request opened on the receiving club's address (phase 4). */
export type OpenedMerge = {
  otherClubName: string
  receivingEmailHint: string
  joiningEmailHint: string
  expiresAt: string
}

/** What a call answered: the body on success, else the status, the error code and the attempts left of a merge. */
export type CallResult<T> =
  { ok: true; value: T } | { ok: false; status: number; code: string | null; remaining?: number }

const JSON_HEADERS = { 'content-type': 'application/json' }

async function call<T>(path: string, init?: RequestInit): Promise<CallResult<T>> {
  try {
    const response = await apiCall<T & { code?: string; remaining?: unknown }>(path, init)
    if (response.ok && (response.result || response.status === 204)) {
      return { ok: true, value: (response.result ?? {}) as T }
    }
    const code = typeof response.result?.code === 'string' ? response.result.code : null
    const remaining = typeof response.result?.remaining === 'number' ? response.result.remaining : undefined
    return { ok: false, status: response.status, code, ...(remaining === undefined ? {} : { remaining }) }
  } catch {
    return { ok: false, status: 0, code: null }
  }
}

/** Whether the signed-in user holds `account_links.use` (the club spot widgets check it before their first read). */
export async function mayUseAccountLinks(): Promise<boolean> {
  const result = await call<{ granted?: unknown[] }>('/api/auth/feature-check', {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ features: ['account_links.use'] }),
  })
  return result.ok && Array.isArray(result.value.granted) && result.value.granted.includes('account_links.use')
}

// The reads of the switcher and the profile answer 403 by design in a lapsed club (#1727): the header keeps the platform
// `apiFetch` quiet and returns the refusal as a status the caller renders.
const OWN_REFUSAL = { headers: { ...OWN_FORBIDDEN_HEADERS } }

export const fetchLinkedClubs = () => call<{ clubs: LinkedClub[] }>(`${ACCOUNT_LINKS_API}/me`, OWN_REFUSAL)

export const fetchLinkingOffered = () => call<{ enabled: boolean }>(`${ACCOUNT_LINKS_API}/link-requests`, OWN_REFUSAL)

export const startSwitch = (targetMembershipId: string, returnPath?: string) =>
  call<{ targetAddress: string }>(`${ACCOUNT_LINKS_API}/handoffs`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify(returnPath ? { targetMembershipId, returnPath } : { targetMembershipId }),
  })

export const requestLink = (invitationToken: string, originSlug: string) =>
  call<{ targetAddress: string }>(`${ACCOUNT_LINKS_API}/link-requests`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ invitationToken, originSlug }),
  })

export const peekCode = (code: string) =>
  call<HandoffPeek>(`${ACCOUNT_LINKS_API}/handoffs/peek?code=${encodeURIComponent(code)}`)

export const confirmLink = (code: string) =>
  call<{ targetAddress: string }>(`${ACCOUNT_LINKS_API}/link-confirmations`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ code }),
  })

export const redeemCode = (code: string) =>
  call<{ redirect: string }>(`${ACCOUNT_LINKS_API}/handoffs/redeem`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ code }),
  })

// --- Phase 4 (#1142): merge and unlink ---

export const startMerge = (receivingSlug: string) =>
  call<{ targetAddress: string }>(`${ACCOUNT_LINKS_API}/merges`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ receivingSlug }),
  })

export const openMerge = (code: string) =>
  call<OpenedMerge>(`${ACCOUNT_LINKS_API}/merges/requests`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ code }),
  })

export const confirmMerge = (codeReceiving: string, codeJoining: string) =>
  call<{ ok: true; otherClubName: string }>(`${ACCOUNT_LINKS_API}/merges/confirm`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ codeReceiving, codeJoining }),
  })

export const unlinkClub = (membershipId: string, updatedAt: string) =>
  call<Record<string, never>>(`${ACCOUNT_LINKS_API}/memberships/${encodeURIComponent(membershipId)}`, {
    method: 'DELETE',
    headers: JSON_HEADERS,
    body: JSON.stringify({ updatedAt }),
  })
// --- "All clubs" (#1141) ---

export type AllClubsClub = {
  membershipId: string
  name: string
  shortName: string
  accent: ClubAccent | null
  current: boolean
  state: 'ok' | 'unavailable'
  /** The club's words for people, read in that club's scope (#1683); absent from older servers (the base texts). */
  vocabulary?: VocabularyId
}

export type AllClubsAction = {
  kind: 'consents_missing' | 'attendance_undeclared' | 'charges_open' | 'messages_unread' | 'documents_unconfirmed'
  count: number
  detail: string | null
  dueDate: string | null
  path: string
}

export type AllClubsActions = { clubs: Array<AllClubsClub & { items: AllClubsAction[] }> }

export type AllClubsCalendarItem = {
  membershipId: string
  clubShortName: string
  occurrenceId: string
  title: string
  startsAt: string
  endsAt: string
  timezone: string
  personFirstName: string | null
  cancelled: boolean
  path: string
}

export type AllClubsCalendar = { from: string; to: string; clubs: AllClubsClub[]; items: AllClubsCalendarItem[] }

export const fetchAllClubsActions = () => call<AllClubsActions>(`${ACCOUNT_LINKS_API}/all/actions`)

export const fetchAllClubsCalendar = (from: string, to: string) =>
  call<AllClubsCalendar>(
    `${ACCOUNT_LINKS_API}/all/calendar?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
  )

/**
 * Opens `path` in the club of `membershipId`: the current club's page directly, another club's through a single-use
 * switch code on its address (DD-GA04), where the person confirms with "Continue as …". False when no code came.
 */
export async function openInClub(club: { membershipId: string; current: boolean }, path: string): Promise<boolean> {
  if (club.current) {
    window.location.assign(path)
    return true
  }
  const result = await startSwitch(club.membershipId, path)
  if (!result.ok) return false
  window.location.assign(result.value.targetAddress)
  return true
}
