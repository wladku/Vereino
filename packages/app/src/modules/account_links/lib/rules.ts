// Pure rules of `account_links` (guardian account spec BR-GA1…BR-GA7, DD-GA04, DD-GA05; phase 1, #1139): the module
// switch, the handoff lifetimes, the club address a person types, the club of a request's host, the allow-listed
// return path, the plan of a link and the BR-GA4 removal rule, and the strictest-role answer. No I/O: the environment
// and the rows are passed in.
import { clubDomain, isStaffAccount } from '@vereino/core'

type Env = Readonly<Record<string, string | undefined>>

/** The purposes of a handoff code (`merge`: phase 4, #1142). */
export type HandoffPurpose = 'link-request' | 'link' | 'switch' | 'merge'

/** How a club account joined its account. */
export type LinkedVia = 'origin' | 'invitation' | 'merge'

/** The environment variable that turns the module on (off by default; production waits for Q-GA02). */
export const ACCOUNT_LINKS_ENV = 'VEREINO_ACCOUNT_LINKS'

const TRUE_TOKENS = new Set(['1', 'true', 'yes', 'on'])

/**
 * Whether the module is on: `VEREINO_ACCOUNT_LINKS` is set to a true token and a club domain is configured — every
 * step works on the clubs' own addresses (DD-GA04), which a one-club instance does not have.
 */
export function accountLinksEnabled(env: Env): boolean {
  return TRUE_TOKENS.has((env[ACCOUNT_LINKS_ENV] ?? '').trim().toLowerCase()) && clubDomain(env) !== null
}

/** BR-GA6: a `link` or `switch` code lives 60 seconds. */
export const HANDOFF_TTL_MS = 60_000

/**
 * A `link-request` or `merge` code lives 15 minutes: it carries the person to their other club's address, where they
 * may first have to sign in (and pass the second factor), before they confirm. It is no credential: it opens nothing
 * without a session of that club, and the confirmation spends it.
 */
export const LINK_REQUEST_TTL_MS = 15 * 60_000

/** The time to live of a new code of `purpose`. */
export function handoffTtlMs(purpose: HandoffPurpose): number {
  return purpose === 'link-request' || purpose === 'merge' ? LINK_REQUEST_TTL_MS : HANDOFF_TTL_MS
}

/** Used and expired codes are deleted 24 hours later (Q-GA03, *Data Models*). */
export const HANDOFF_RETENTION_MS = 24 * 60 * 60_000

/** The cut-off before which a used or expired code is deleted. */
export function handoffCleanupCutoff(now: Date): Date {
  return new Date(now.getTime() - HANDOFF_RETENTION_MS)
}

const LABEL_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

/** The club domain without its port, for matching a typed address or a `Host` header. */
function bareDomain(env: Env): string | null {
  const domain = clubDomain(env)
  return domain ? domain.replace(/:\d+$/, '') : null
}

/**
 * The public slug a person typed as the address of their club (J-GA01 step 3): `orlik`, `orlik.<club domain>` or a
 * full URL of it, in any case, with or without a path. Null for anything else, including another domain. Whether the
 * slug names a club is the D-024 lookup's answer.
 */
export function slugFromClubAddress(input: unknown, env: Env): string | null {
  if (typeof input !== 'string') return null
  const domain = bareDomain(env)
  if (!domain) return null
  let host = input.trim().toLowerCase()
  if (host === '' || host.length > 300) return null
  host = host.replace(/^https?:\/\//, '')
  host = host.split(/[/?#]/, 1)[0].replace(/:\d+$/, '').replace(/\.$/, '')
  if (host.endsWith(`.${domain}`)) host = host.slice(0, -(domain.length + 1))
  return LABEL_PATTERN.test(host) ? host : null
}

/**
 * The slug of the club a request's `Host` header names (`<slug>.<club domain>`, the port of a domain written with one
 * must match), or null for the instance's own address, another host, or a one-club instance. Mirrors `club_core`'s
 * `requestHost` for the label only; whether it names a club is the D-024 lookup's answer.
 */
export function slugFromHost(hostHeader: string | null | undefined, env: Env): string | null {
  const domain = clubDomain(env)
  if (!domain) return null
  const raw = (hostHeader ?? '').trim().toLowerCase()
  const host = domain.includes(':') ? raw : raw.replace(/:\d+$/, '')
  if (!host.endsWith(`.${domain}`)) return null
  const label = host.slice(0, -(domain.length + 1))
  return label !== 'www' && LABEL_PATTERN.test(label) ? label : null
}

const RETURN_PATH_PATTERN = /^\/(?:club|backend)(?:\/[A-Za-z0-9._~-]+)*\/?(?:\?[A-Za-z0-9._~=&%-]*)?$/

/**
 * The return path of a switch (*Data Models*: an allow-listed `/club/...` path, or since E39-S07 (#1148) a
 * `/backend/...` path of the admin panel's switcher): `undefined`, `null` or `''` mean none; a path under `/club` or
 * `/backend` without `..`, `//` or a fragment is kept; anything else is `invalid` (the route answers 422), so the code
 * can never send the person to another site.
 */
export function returnPathOf(value: unknown): { ok: true; path: string | null } | { ok: false } {
  if (value === undefined || value === null || value === '') return { ok: true, path: null }
  if (typeof value !== 'string' || value.length > 512 || value.includes('..')) return { ok: false }
  return RETURN_PATH_PATTERN.test(value) ? { ok: true, path: value } : { ok: false }
}

/** Whether a return path opens the admin panel (`/backend`, `/backend/...` or `/backend?...`). */
export function isPanelPath(path: string): boolean {
  return path === '/backend' || path.startsWith('/backend/') || path.startsWith('/backend?')
}

/**
 * Where a redeemed switch lands (E39-S07, #1148): the switch's return path, or `fallback` when there is none. A panel
 * path is kept only when the club's own user holds a staff role in that club (`isStaffAccount` of its own roles, never
 * a role of another club, REQ-GA06); a member there lands on `fallback` (the member app) instead of a panel it cannot
 * use.
 */
export function switchLanding(returnPath: string | null, roles: readonly string[], fallback: string): string {
  if (!returnPath) return fallback
  if (isPanelPath(returnPath) && !isStaffAccount(roles)) return fallback
  return returnPath
}

/** The page that redeems a code on its club's address. */
export function handoffAddress(origin: string, rawCode: string): string {
  return `${origin.replace(/\/+$/, '')}/club/link/${encodeURIComponent(rawCode)}`
}

/** One membership row as the rules read it (ids and scope only). */
export type MembershipRow = {
  id: string
  tenantId: string
  organizationId: string
  userId: string
  accountId: string
}

export type LinkPlan =
  { ok: true; accountId: string; createOrigin: boolean } | { ok: false; code: 'already_linked' | 'club_already_linked' }

/**
 * What a link writes (BR-GA1, BR-GA2, BR-GA4): the origin user's account when it has one, else a new account whose
 * origin row is created with the invited club's row. Refused when the invited user already belongs to an account, or
 * the origin account already holds a row of the invited club.
 */
export function planLink(input: {
  /** The rows of the origin user's account; empty when the origin user has no row (a single-club person). */
  originAccount: readonly MembershipRow[]
  /** Whether the invited user already has a row. */
  invitedUserLinked: boolean
  invitedTenantId: string
  newAccountId: string
}): LinkPlan {
  if (input.invitedUserLinked) return { ok: false, code: 'already_linked' }
  if (input.originAccount.some((row) => row.tenantId === input.invitedTenantId)) {
    return { ok: false, code: 'club_already_linked' }
  }
  if (input.originAccount.length > 0) {
    return { ok: true, accountId: input.originAccount[0].accountId, createOrigin: false }
  }
  return { ok: true, accountId: input.newAccountId, createOrigin: true }
}

/**
 * BR-GA4: the rows to delete when `removedIds` leave the account `rows`: those rows, and the last remaining one when
 * only one would be left (a single-club person has no row).
 */
export function rowsToDelete(rows: readonly MembershipRow[], removedIds: readonly string[]): MembershipRow[] {
  const removed = new Set(removedIds)
  const leaving = rows.filter((row) => removed.has(row.id))
  const staying = rows.filter((row) => !removed.has(row.id))
  return staying.length === 1 ? [...leaving, staying[0]] : leaving
}

/** One linked club user's standing in its own club, for the strictest-role rule. */
export type LinkedStanding = { secondFactorRequired: boolean; roles: readonly string[] }

export type SessionRule = { secondFactorRequired: boolean; staff: boolean }

/**
 * BR-GA7 (DD-GA07): the second factor is required when any linked club user holds the requirement, and the session is
 * a staff session when any linked club user's roles make a staff account.
 */
export function strictestRule(standings: readonly LinkedStanding[]): SessionRule {
  return {
    secondFactorRequired: standings.some((standing) => standing.secondFactorRequired),
    staff: standings.some((standing) => isStaffAccount(standing.roles)),
  }
}

/**
 * BR-GA7 for a merge (#1183): whether joining `other` makes the rule of `own` stricter — it brings the second-factor
 * requirement or a staff session that `own` lacks. The sessions of a side whose rule a merge raises end at once.
 */
export function raisesRule(own: SessionRule, other: SessionRule): boolean {
  return (other.secondFactorRequired && !own.secondFactorRequired) || (other.staff && !own.staff)
}

/** The other clubs of an account, as the switcher lists them: by club name, the current club first. */
export function orderClubs<T extends { current: boolean; name: string }>(clubs: readonly T[]): T[] {
  return [...clubs].sort((a, b) => Number(b.current) - Number(a.current) || a.name.localeCompare(b.name))
}

// --- Merge of an existing second account (phase 4, J-GA05, DD-GA10; #1142) ---

/** The states of a merge request: `open` until merged (`done`), or closed by five wrong attempts or a new request. */
export type MergeRequestState = 'open' | 'done' | 'closed'

/** A merge request and its codes live 15 minutes (*Data Models*). */
export const MERGE_REQUEST_TTL_MS = 15 * 60_000

/** Wrong attempts allowed per request; the fifth closes it (J-GA05 step 4, *Security*). */
export const MERGE_MAX_ATTEMPTS = 5

/** After five wrong attempts the person starts again after 15 minutes (J-GA05 step 4). */
export const MERGE_LOCK_MS = 15 * 60_000

/** `POST merges`: three merges started per user per day (*API*). */
export const MERGE_DAILY_LIMIT = { points: 3, duration: 24 * 60 * 60, keyPrefix: 'account_links_merge_user' } as const

/** A merge request as the rules read it. */
export type MergeRequestView = {
  state: MergeRequestState
  attempts: number
  expiresAt: Date
  endedAt: Date | null
}

/** Whether a request was closed by the fifth wrong attempt. */
export function mergeRequestLocked(request: MergeRequestView): boolean {
  return request.state === 'closed' && request.attempts >= MERGE_MAX_ATTEMPTS
}

/**
 * Where a request stands at `now`: `open` while codes may be entered, `locked` after five wrong attempts (for 15
 * minutes after it closed, then `ended`), `expired` after its 15 minutes, `ended` once merged or replaced.
 */
export function mergeRequestStanding(request: MergeRequestView, now: Date): 'open' | 'locked' | 'expired' | 'ended' {
  if (mergeRequestLocked(request)) {
    const closedAt = request.endedAt ?? request.expiresAt
    return closedAt.getTime() + MERGE_LOCK_MS > now.getTime() ? 'locked' : 'ended'
  }
  if (request.state !== 'open') return 'ended'
  return request.expiresAt.getTime() > now.getTime() ? 'open' : 'expired'
}

export type MergeAttempt =
  { outcome: 'merge' } | { outcome: 'wrong'; attempts: number; remaining: number; locked: boolean }

/**
 * One entry of both codes: both right merges; anything else counts one wrong attempt, and the fifth locks the request.
 * A code that is not six digits counts as wrong too, so guessing never costs less than an attempt.
 */
export function mergeAttempt(input: { receivingOk: boolean; joiningOk: boolean; attempts: number }): MergeAttempt {
  if (input.receivingOk && input.joiningOk) return { outcome: 'merge' }
  const attempts = input.attempts + 1
  const remaining = Math.max(0, MERGE_MAX_ATTEMPTS - attempts)
  return { outcome: 'wrong', attempts, remaining, locked: remaining === 0 }
}

/** The `updatedAt` a client sent as the version of a row: a valid date, or null. */
export function versionOf(value: unknown): Date | null {
  if (typeof value !== 'string' || value.trim() === '') return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

/** Whether a row's `updatedAt` still equals the version a client sent (millisecond precision). */
export function versionMatches(updatedAt: Date, version: Date): boolean {
  return updatedAt.getTime() === version.getTime()
}
