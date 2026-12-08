// The public identity of the club a sessionless address installs (#1060): its name, colour and logo id while it publishes
// its page, else null. Read through the approved public slug lookup of `clubCorePublicSite` (D-024/D-026), and kept per
// slug for `WEB_APP_CLUB_TTL_MS` (`lib/slug-cache.ts`), so the manifest, the app icons and the theme colour of every page
// on a club address no longer run the lookup on each request. Only public values are kept, under the globally unique
// public slug. One store per process (on `globalThis`), so the API routes and the page layout share it. A failed read is
// not kept; the caller answers with Vereino's identity as before. Changes to a club show within the window.
//
// A flood of distinct slugs (#1235): a slug that names no club is kept in a small bucket of its own, so it never pushes
// a real club out of the cache, and every cache miss counts against a per-client limit (`WEB_APP_CLUB_LOOKUP_LIMIT`,
// through the sessionless limiter of `foundation`) before the lookup runs. A client over the limit gets no lookup and
// the caller answers with Vereino's identity; a request served from the cache is never counted.
import { createLogger } from '@open-mercato/shared/lib/logger'
import { noteClientAddress, sessionlessRateLimiter } from '@/modules/foundation'
import {
  WEB_APP_CLUB_LOOKUP_LIMIT,
  WEB_APP_CLUB_MAX_ENTRIES,
  WEB_APP_CLUB_MAX_UNKNOWN_ENTRIES,
  WEB_APP_CLUB_TTL_MS,
  createSlugCache,
  type SlugCache,
} from '../lib/slug-cache'
import { publicLogoVersion } from '../lib/web-app'
import type { ClubCorePublicSite } from './public-site'

export type WebAppClub = { name: string; accentColor: string | null; logoId: string | null }

const logger = createLogger('club_core.web-app-club')

const STORE = Symbol.for('vereino.club_core.webAppClubs.v2')

function store(): SlugCache<WebAppClub | null> {
  const holder = globalThis as { [STORE]?: SlugCache<WebAppClub | null> }
  holder[STORE] ??= createSlugCache<WebAppClub | null>({
    ttlMs: WEB_APP_CLUB_TTL_MS,
    maxEntries: WEB_APP_CLUB_MAX_ENTRIES,
    maxUnknownEntries: WEB_APP_CLUB_MAX_UNKNOWN_ENTRIES,
  })
  return holder[STORE]
}

/**
 * True when the client of the current request may cause one more slug lookup (`WEB_APP_CLUB_LOOKUP_LIMIT`). The client
 * address comes from the request headers as the API dispatcher reads it; the limiter fails open, as on every other
 * sessionless route.
 */
async function lookupAllowed(): Promise<boolean> {
  const { headers } = await import('next/headers')
  const request = { headers: await headers() }
  const service = await sessionlessRateLimiter(request)
  if (!service) return true
  const { getClientIp, RATE_LIMIT_FALLBACK_KEY } = await import('@open-mercato/shared/lib/ratelimit/helpers')
  const clientIp = getClientIp(request as unknown as Request, service.trustProxyDepth)
  noteClientAddress(request, clientIp, service.trustProxyDepth)
  const result = await service.consume(clientIp ?? RATE_LIMIT_FALLBACK_KEY, { ...WEB_APP_CLUB_LOOKUP_LIMIT })
  if (!result.allowed) {
    logger.info('Slug lookups over the per-client limit; Vereino is shown', {
      keyPrefix: WEB_APP_CLUB_LOOKUP_LIMIT.keyPrefix,
    })
  }
  return result.allowed
}

/**
 * The publishing club `slug` names, or null. `site` resolves the public site only on a miss (null when it is not
 * registered), so a kept slug costs no container, no limiter call and no query.
 */
export async function webAppClub(
  slug: string,
  site: () => Promise<ClubCorePublicSite | null>,
): Promise<WebAppClub | null> {
  const cache = store()
  const kept = cache.peek(slug)
  if (kept) return kept
  const allowed = await lookupAllowed().catch((error: unknown) => {
    logger.warn('The slug lookup limit could not be counted; the lookup runs', {
      errorName: error instanceof Error ? error.name : typeof error,
    })
    return true
  })
  if (!allowed) return null
  return cache.read(slug, async () => {
    const resolved = await site()
    if (!resolved) return null
    const frame = await resolved.clubFrame(slug)
    if (frame.status !== 'ok') return null
    const { club } = frame.value
    return {
      name: club.name,
      accentColor: club.accent?.color ?? null,
      logoId: club.logo.source === 'club' ? publicLogoVersion(club.logo.url) : null,
    }
  })
}
