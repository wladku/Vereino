// The TLS gate of a host of Vereino's own (VPS spec DD-H04, DD-H05, BR-H1, A-H05, A-H12; E33-S02 #944). Caddy obtains a
// certificate on demand for a host it has none for, after asking `GET /api/club_core/tls-ask?domain=<host>` whether
// the host is one of the instance's own. Pure: the route passes in the header, the query and the environment, and the
// counts of the issuance limit. A host is known (BR-H1) when it is the host of `APP_URL`, the bare club domain,
// `www.<club domain>` or `<slug>.<club domain>` of a live club (the slug lookup itself is `clubCorePublicSite`'s).
import { timingSafeEqual } from 'node:crypto'
import { clubDomain } from '@vereino/core'
import { requestHost } from './club-host'

type Env = Readonly<Record<string, string | undefined>>

/** The header only Caddy's internal `:8081` site sets (`header_up`); the public site strips a client-sent one. */
export const TLS_ASK_HEADER = 'x-vereino-tls-ask'

/** The log line of a refused new host (DD-H05); the host check reports it. */
export const TLS_LIMITED_SIGNAL = 'vereino.ops.tls.limited'

/** What a host asked for names: an instance host, a club's address (its slug may name no club) or nothing of ours. */
export type TlsAskTarget = { kind: 'instance' } | { kind: 'club'; slug: string } | { kind: 'refused' }

const MAX_HOST_LENGTH = 253
/** A DNS host name: dot-separated labels of letters, digits and inner hyphens, 1–63 characters each. No port. */
const HOST_NAME = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/

/**
 * True when the request carries the configured secret (constant-time compare). An unset or blank secret refuses
 * every request (A-H12: fail closed), so the route answers nothing until the host's secrets file sets it.
 */
export function tlsAskSecretMatches(header: string | null | undefined, env: Env): boolean {
  const secret = (env.VEREINO_TLS_ASK_SECRET ?? '').trim()
  if (secret === '' || typeof header !== 'string') return false
  const expected = Buffer.from(secret, 'utf8')
  const provided = Buffer.from(header.trim(), 'utf8')
  return provided.length === expected.length && timingSafeEqual(provided, expected)
}

/** The host name of `APP_URL` without its port (Caddy asks for a host, never a port), or null. */
function appHostName(env: Env): string | null {
  try {
    return new URL(env.APP_URL?.trim() ?? '').hostname.toLowerCase()
  } catch {
    return null
  }
}

/**
 * What `domain` (the `domain` query of the ask) names under BR-H1. A value that is not a plain host name — empty,
 * longer than 253 characters, with a port, a path, a trailing dot or any other character — is refused, and so is
 * every host while no club domain is configured, except the host of `APP_URL`.
 */
export function tlsAskTarget(domain: string | null | undefined, env: Env): TlsAskTarget {
  const host = (domain ?? '').trim().toLowerCase()
  if (host.length === 0 || host.length > MAX_HOST_LENGTH || !HOST_NAME.test(host)) return { kind: 'refused' }
  if (host === appHostName(env)) return { kind: 'instance' }
  // A club domain written with a port (only the integration tests do) names no host Caddy would ask for.
  const configured = clubDomain(env)
  if (!configured || configured.includes(':')) return { kind: 'refused' }
  const named = requestHost(host, env)
  if (named.kind === 'instance') return { kind: 'instance' }
  if (named.kind === 'club') return { kind: 'club', slug: named.slug }
  return { kind: 'refused' }
}

/** A limiter window of the issuance limit (DD-H05, A-H05), counted through the platform rate limiter. */
export type IssuanceWindow = { key: string; config: { points: number; duration: number; keyPrefix: string } }

const HOUR = 3_600
const DAY = 86_400

/** New hosts approved per hour (DD-H05). */
export const TLS_NEW_HOSTS_PER_HOUR = 10
/** New hosts approved per rolling 7 days (DD-H05): below Let's Encrypt's 50 certificates per registered domain. */
export const TLS_NEW_HOSTS_PER_WEEK = 40
/**
 * Calendar days (UTC) summed for the weekly limit: any 168 hours lie within 8 calendar days, so 40 over today and the 7
 * days before it holds 40 over every rolling 7 days.
 */
export const TLS_WEEK_DAYS = 8

/** A host approved once is approved again without counting for this long (a retry never spends the budget twice). */
export const TLS_APPROVED_HOST: IssuanceWindow['config'] = {
  points: 1,
  duration: TLS_WEEK_DAYS * DAY,
  keyPrefix: 'vereino_tls_ask_host',
}

/** The instance-wide hourly window. */
export const TLS_HOUR_WINDOW: IssuanceWindow = {
  key: 'instance',
  config: { points: TLS_NEW_HOSTS_PER_HOUR, duration: HOUR, keyPrefix: 'vereino_tls_ask_hour' },
}

/** The day windows of the weekly limit, today first (`day:YYYY-MM-DD`, UTC). */
export function issuanceDayWindows(now: Date): IssuanceWindow[] {
  const config = { points: TLS_NEW_HOSTS_PER_WEEK, duration: TLS_WEEK_DAYS * DAY, keyPrefix: 'vereino_tls_ask_day' }
  return Array.from({ length: TLS_WEEK_DAYS }, (_, back) => ({
    key: `day:${new Date(now.getTime() - back * DAY * 1000).toISOString().slice(0, 10)}`,
    config,
  }))
}

/** Seconds until the next UTC midnight, at least 1. */
function secondsToMidnight(now: Date): number {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)
  return Math.max(1, Math.ceil((next - now.getTime()) / 1000))
}

/**
 * Whether one more new host may be approved, from the hosts already approved in the current hour window
 * (`hourCount`, resetting in `hourMsBeforeNext`) and on each of the last `TLS_WEEK_DAYS` days (`dayCounts`, today
 * first). Over a limit the answer carries `Retry-After` seconds: the hour window's end, or the next UTC midnight, when
 * the oldest day leaves the week.
 */
export function issuanceDecision(input: {
  hourCount: number
  hourMsBeforeNext: number
  dayCounts: readonly number[]
  now: Date
}): { allowed: true } | { allowed: false; retryAfter: number; window: 'hour' | 'week' } {
  if (input.hourCount >= TLS_NEW_HOSTS_PER_HOUR) {
    return { allowed: false, retryAfter: Math.max(1, Math.ceil(input.hourMsBeforeNext / 1000)), window: 'hour' }
  }
  const week = input.dayCounts.reduce((sum, count) => sum + count, 0)
  if (week >= TLS_NEW_HOSTS_PER_WEEK) {
    return { allowed: false, retryAfter: secondsToMidnight(input.now), window: 'week' }
  }
  return { allowed: true }
}
