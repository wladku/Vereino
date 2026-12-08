// What the web app needs for the store app (Google Play spec phase 1, DD-GP02, DD-GP03, DD-GP07, REQ-GP02, REQ-GP04,
// REQ-GP07, REQ-GP11; E40-S02 #1191): the Digital Asset Links statement, the club finder's label, target and `?next=`
// guard, the last club kept on the device, the TWA flag and the origins `club_core list-origins` prints. Pure: the
// environment, the stored values and the URLs are passed in; nothing here reads a database or a browser API.
import { clubDomain, clubOrigin } from '@vereino/core'
import { isReservedClubSlug } from './club-onboarding'
import { isPublicSlug } from './publication'
import type { RequestHost } from './club-host'

type Env = Readonly<Record<string, string | undefined>>

/** The finder's path on the instance host (REQ-GP02; `/start` is the platform's start page). */
export const CLUB_FINDER_PATH = '/find-club'
/** The Vereino privacy policy (REQ-GP05) and the public account deletion page (REQ-GP07). */
export const VEREINO_PRIVACY_PATH = '/privacy'
export const ACCOUNT_DELETION_PATH = '/account-deletion'
/** Where "Sign in and delete the account" leads after the finder: "Delete account" on the profile (phase 2, #1192). */
export const ACCOUNT_DELETION_NEXT = '/club/profile/delete-account'
/** The signed-out page "Delete account" lands on after the login was deleted (#1192). */
export const ACCOUNT_DELETED_PATH = '/account-deleted'
/** The placeholder a `?next=` path may carry for the found club's public slug (`/p/{club}/privacy`). */
export const FINDER_CLUB_PLACEHOLDER = '{club}'

/** `localStorage` key on the instance origin: the origin of the last club the finder found (DD-GP02). */
export const LAST_CLUB_STORAGE_KEY = 'vereino.lastClubOrigin'
/** `sessionStorage` key on every origin: set while the page runs inside the store app (DD-GP07). */
export const TWA_STORAGE_KEY = 'vereino.twa'
/** The one-time query parameter that carries the TWA flag from the finder to a club's origin (DD-GP07). */
export const TWA_QUERY_PARAM = 'vereino_twa'
/** The referrer Chrome sets on the launch navigation of the app (and of its staging build `org.vereino.app.staging`). */
export const TWA_REFERRER_PREFIX = 'android-app://org.vereino.app'

/** The longest DNS label, and so the longest club label the finder accepts. */
export const CLUB_LABEL_MAX_LENGTH = 63

/** The finder's lookup answers per client address and minute (spec *API*: 20/min/IP; the 21st answers 429). */
export const CLUB_FINDER_RATE_LIMIT = { points: 20, duration: 60, keyPrefix: 'club_core_club_finder' } as const

/**
 * A typed club label as the lookup reads it (trimmed, lower-case), or null when it cannot be a club's address: longer
 * than a DNS label, not a public slug, or a reserved label (`app`, `www`, …).
 */
export function clubLabel(raw: string | null | undefined): string | null {
  const label = (raw ?? '').trim().toLowerCase()
  if (label.length > CLUB_LABEL_MAX_LENGTH || !isPublicSlug(label) || isReservedClubSlug(label)) return null
  return label
}

/** Whether the finder answers on this host: the instance's own address only (spec *API*: instance host only). */
export function isFinderHost(host: RequestHost): boolean {
  return host.kind === 'instance'
}

/** The `start_url` (and `id`) of the web app manifest of a host: the finder on the instance host, `/club` elsewhere. */
export function webAppStartUrl(host: RequestHost, memberStartUrl: string): string {
  return host.kind === 'instance' ? CLUB_FINDER_PATH : memberStartUrl
}

/**
 * The `?next=` path the finder keeps (open-redirect guard): a path on the club's origin starting with `/club/` or `/p/`,
 * without a scheme, a protocol-relative start, a backslash or a control character; null otherwise.
 */
export function finderNextPath(next: string | string[] | null | undefined): string | null {
  if (typeof next !== 'string') return null
  const value = next.trim()
  if (value.length === 0 || value.length > 500) return null
  if (/[\\\u0000-\u001f\u007f]/.test(value)) return null
  if (!value.startsWith('/club/') && !value.startsWith('/p/')) return null
  return value
}

/**
 * Where the finder sends a person after a successful lookup: `next` (its `{club}` placeholder replaced by the label) or
 * `fallback` on the found club's origin, with the one-time TWA parameter while the page runs in the store app.
 */
export function finderTarget(input: {
  origin: string
  label: string
  next: string | null
  fallback: string
  twa: boolean
}): string {
  const path = input.next ? input.next.split(FINDER_CLUB_PLACEHOLDER).join(input.label) : input.fallback
  const url = new URL(path, `${input.origin}/`)
  if (input.twa) url.searchParams.set(TWA_QUERY_PARAM, '1')
  return url.toString()
}

/**
 * The club label of a stored last-club origin, or null when the value is not exactly a club's origin on this club
 * domain (`http(s)://<label>.<domain>`): a tampered value is then dropped instead of used.
 */
export function lastClubLabel(stored: string | null | undefined, domain: string | null | undefined): string | null {
  if (!stored || !domain) return null
  const match = /^https?:\/\/([^/]+)$/.exec(stored)
  if (!match) return null
  const host = match[1].toLowerCase()
  const suffix = `.${domain.toLowerCase()}`
  if (!host.endsWith(suffix)) return null
  return clubLabel(host.slice(0, -suffix.length))
}

/** Whether a document referrer is the store app's launch navigation (DD-GP07). */
export function isTwaLaunchReferrer(referrer: string | null | undefined): boolean {
  const value = referrer ?? ''
  return (
    value === TWA_REFERRER_PREFIX ||
    value.startsWith(`${TWA_REFERRER_PREFIX}.`) ||
    value.startsWith(`${TWA_REFERRER_PREFIX}/`)
  )
}

/** `href` without the one-time TWA parameter, or null when it carries none (nothing to replace). */
export function withoutTwaParam(href: string): string | null {
  const url = new URL(href)
  if (!url.searchParams.has(TWA_QUERY_PARAM)) return null
  url.searchParams.delete(TWA_QUERY_PARAM)
  return url.toString()
}

/** The Digital Asset Links statement (REQ-GP04, DD-GP03), as `/.well-known/assetlinks.json` answers it. */
export type AssetLinksStatement = Array<{
  relation: ['delegate_permission/common.handle_all_urls']
  target: { namespace: 'android_app'; package_name: string; sha256_cert_fingerprints: string[] }
}>

/** An Android application id: dot-separated segments, each a letter followed by letters, digits or `_`; two at least. */
const ANDROID_PACKAGE = /^[a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z][a-zA-Z0-9_]*)+$/
/** A SHA-256 certificate fingerprint: 32 bytes as colon-separated hex pairs. */
const SHA256_FINGERPRINT = /^[0-9A-F]{2}(?::[0-9A-F]{2}){31}$/

/**
 * The statement for the configured package (`VEREINO_ANDROID_PACKAGE`) and certificate fingerprints
 * (`VEREINO_ANDROID_CERT_SHA256`, comma-separated; production lists the Play app signing certificate only, #1239), or null while
 * either is unset or malformed — the route then answers 404 and the app shows Chrome's address bar (fail closed).
 */
export function assetLinksStatement(env: Env): AssetLinksStatement | null {
  const packageName = (env.VEREINO_ANDROID_PACKAGE ?? '').trim()
  if (!ANDROID_PACKAGE.test(packageName)) return null
  const fingerprints = (env.VEREINO_ANDROID_CERT_SHA256 ?? '')
    .split(',')
    .map((value) => value.trim().toUpperCase())
    .filter((value) => value.length > 0)
  if (fingerprints.length === 0 || !fingerprints.every((value) => SHA256_FINGERPRINT.test(value))) return null
  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: packageName,
        sha256_cert_fingerprints: [...new Set(fingerprints)],
      },
    },
  ]
}

/** The asset links answer is the same on every known host for an hour (DD-GP03). */
export const ASSET_LINKS_CACHE_CONTROL = 'public, max-age=3600'

/**
 * How long the answer "this club label names a live club" of the asset links route is kept per process (#1261), and
 * how many labels at most: a new or deleted club shows within this time.
 */
export const ASSET_LINKS_HOST_TTL_MS = 15_000
export const ASSET_LINKS_HOST_MAX_ENTRIES = 500

/**
 * Club-slug lookups one client may cause through the asset links route (#1261): cache misses per minute and client
 * address. A label answered from the cache is not counted; over the limit the route answers 404 without a lookup.
 */
export const ASSET_LINKS_HOST_LOOKUP_LIMIT = {
  points: 60,
  duration: 60,
  keyPrefix: 'club_core_asset_links_lookup',
} as const

/**
 * The origins of the given live club slugs (`club_core list-origins`, DD-GP04): sorted, without duplicates; slugs that
 * cannot be a club's address are skipped. Empty while no club domain is configured.
 */
export function clubOrigins(slugs: readonly string[], env: Env): string[] {
  if (!clubDomain(env)) return []
  const labels = new Set(slugs.map((slug) => clubLabel(slug)).filter((label): label is string => label !== null))
  return [...labels].sort().map((label) => clubOrigin(label, env) as string)
}

/** A trimmed, non-empty configuration value, or null (`VEREINO_OPERATOR_CONTACT_EMAIL`, `VEREINO_STORE_PUBLISHER_NAME`). */
export function configuredText(
  env: Env,
  name: 'VEREINO_OPERATOR_CONTACT_EMAIL' | 'VEREINO_STORE_PUBLISHER_NAME',
): string | null {
  const value = (env[name] ?? '').trim()
  return value === '' ? null : value
}
