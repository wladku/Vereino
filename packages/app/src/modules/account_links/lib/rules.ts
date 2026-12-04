// Pure rules of `account_links` (guardian account spec BR-GA1…BR-GA7, DD-GA04, DD-GA05; phase 1, #1139): the module
// switch, the handoff lifetimes, the club address a person types, the club of a request's host, the allow-listed
// return path, the plan of a link and the BR-GA4 removal rule, and the strictest-role answer. No I/O: the environment
// and the rows are passed in.
import { clubDomain, isStaffAccount } from '@vereino/core'

type Env = Readonly<Record<string, string | undefined>>

/** The purposes of a handoff code (`merge` is phase 4). */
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
 * A `link-request` code lives 15 minutes: it carries the person to their first club's address, where they may first
 * have to sign in (and pass the second factor), before they confirm. It is no credential: it opens nothing without a
 * session of the first club, and the confirmation spends it.
 */
export const LINK_REQUEST_TTL_MS = 15 * 60_000

/** The time to live of a new code of `purpose`. */
export function handoffTtlMs(purpose: HandoffPurpose): number {
  return purpose === 'link-request' ? LINK_REQUEST_TTL_MS : HANDOFF_TTL_MS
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

const RETURN_PATH_PATTERN = /^\/club(?:\/[A-Za-z0-9._~-]+)*\/?(?:\?[A-Za-z0-9._~=&%-]*)?$/

/**
 * The return path of a switch (*Data Models*: an allow-listed `/club/...` path): `undefined`, `null` or `''` mean
 * none; a path under `/club` without `..`, `//` or a fragment is kept; anything else is `invalid` (the route answers
 * 422), so the code can never send the person to another site.
 */
export function returnPathOf(value: unknown): { ok: true; path: string | null } | { ok: false } {
  if (value === undefined || value === null || value === '') return { ok: true, path: null }
  if (typeof value !== 'string' || value.length > 512 || value.includes('..')) return { ok: false }
  return RETURN_PATH_PATTERN.test(value) ? { ok: true, path: value } : { ok: false }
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

/** The other clubs of an account, as the switcher lists them: by club name, the current club first. */
export function orderClubs<T extends { current: boolean; name: string }>(clubs: readonly T[]): T[] {
  return [...clubs].sort((a, b) => Number(b.current) - Number(a.current) || a.name.localeCompare(b.name))
}
