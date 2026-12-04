'use client'
// The client calls of `account_links` (guardian account spec *UI and Interaction Contracts*; #1139). Plain `apiCall`
// outside react-query, so a refusal never raises the platform's "Access denied" toast; each caller renders its own
// state from the status.
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import type { ClubAccent } from '@vereino/core'

export const ACCOUNT_LINKS_API = '/api/account_links'

export type LinkedClub = {
  membershipId: string
  name: string
  shortName: string
  accent: ClubAccent | null
  address: string | null
  current: boolean
  /** Phase 2 (#1140): whether that club's account has the same password as this one. */
  passwordSynced: boolean
  passwordSyncedAt: string | null
}

export type HandoffPeek = {
  purpose: 'link-request' | 'link' | 'switch'
  firstName: string | null
  clubName: string
  clubShortName: string
  hostClubName: string
  otherClubName: string | null
  signedIn: boolean
}

/** What a call answered: the body on success, else the status and the error code. */
export type CallResult<T> = { ok: true; value: T } | { ok: false; status: number; code: string | null }

const JSON_HEADERS = { 'content-type': 'application/json' }

async function call<T>(path: string, init?: RequestInit): Promise<CallResult<T>> {
  try {
    const response = await apiCall<T & { code?: string }>(path, init)
    if (response.ok && response.result) return { ok: true, value: response.result }
    const code = typeof response.result?.code === 'string' ? response.result.code : null
    return { ok: false, status: response.status, code }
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

export const fetchLinkedClubs = () => call<{ clubs: LinkedClub[] }>(`${ACCOUNT_LINKS_API}/me`)

export const fetchLinkingOffered = () => call<{ enabled: boolean }>(`${ACCOUNT_LINKS_API}/link-requests`)

export const startSwitch = (targetMembershipId: string) =>
  call<{ targetAddress: string }>(`${ACCOUNT_LINKS_API}/handoffs`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ targetMembershipId }),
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
