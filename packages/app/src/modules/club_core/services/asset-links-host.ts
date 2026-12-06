// Whether a club label names a live club, for `GET /.well-known/assetlinks.json` (#1261). The route lives under
// `src/app`, so neither the API dispatcher's `rateLimit` nor the `src/proxy.ts` matcher covers it; without this, every
// request with a made-up label in `Host` ran one API bootstrap and one public slug lookup (D-024/D-026, Q-GP04).
//
// The answer is kept per slug for `ASSET_LINKS_HOST_TTL_MS` (`lib/slug-cache.ts`, the cache of the web app routes,
// #1060), "no club" included, so a repeated label costs nothing. Only a cache miss runs the lookup, and it first counts
// against a per-client limit (`ASSET_LINKS_HOST_LOOKUP_LIMIT`, through the sessionless limiter of `foundation`, the
// client address as the API dispatcher reads it). Over the limit the miss is refused: no bootstrap, no lookup, nothing
// kept, and the route answers 404. The limiter fails open, as on every other sessionless route. A failed lookup is not
// kept, so the route answers 503 and the next request tries again. Only a yes or no is kept, under the public slug.
import { createLogger } from '@open-mercato/shared/lib/logger'
import { noteClientAddress, sessionlessRateLimiter } from '@/modules/foundation'
import { createSlugCache, type SlugCache } from '../lib/slug-cache'
import { ASSET_LINKS_HOST_LOOKUP_LIMIT, ASSET_LINKS_HOST_MAX_ENTRIES, ASSET_LINKS_HOST_TTL_MS } from '../lib/store-app'
import type { ClubCorePublicSite } from './public-site'

const logger = createLogger('club_core').child({ component: 'asset-links-host' })

// `true` for a live club, `null` for no club: a null value is what the slug cache treats as "names no club".
type Known = true | null

const STORE = Symbol.for('vereino.club_core.assetLinksHosts')

function store(): SlugCache<Known> {
  const holder = globalThis as { [STORE]?: SlugCache<Known> }
  holder[STORE] ??= createSlugCache<Known>({ ttlMs: ASSET_LINKS_HOST_TTL_MS, maxEntries: ASSET_LINKS_HOST_MAX_ENTRIES })
  return holder[STORE]
}

type HeaderSource = { headers: Pick<Headers, 'get'> }

/** The lookup was not run: the client is over `ASSET_LINKS_HOST_LOOKUP_LIMIT`. */
class LookupRefused extends Error {
  constructor() {
    super('Club-slug lookups over the per-client limit')
    this.name = 'LookupRefused'
  }
}

/** True when the client of `request` may cause one more lookup; true as well when the limiter cannot count. */
async function lookupAllowed(request: HeaderSource): Promise<boolean> {
  try {
    const limiter = await sessionlessRateLimiter(request)
    if (!limiter) return true
    const { getClientIp, RATE_LIMIT_FALLBACK_KEY } = await import('@open-mercato/shared/lib/ratelimit/helpers')
    const clientIp = getClientIp(request as unknown as Request, limiter.trustProxyDepth)
    noteClientAddress(request, clientIp, limiter.trustProxyDepth)
    const result = await limiter.consume(clientIp ?? RATE_LIMIT_FALLBACK_KEY, { ...ASSET_LINKS_HOST_LOOKUP_LIMIT })
    return result.allowed
  } catch (error: unknown) {
    logger.warn('The asset links lookup limit could not be counted; the lookup runs', {
      errorName: error instanceof Error ? error.name : typeof error,
    })
    return true
  }
}

/**
 * `known` when `slug` names a live club, `unknown` when it does not, `refused` when the client is over the lookup limit
 * (no lookup ran). `site` resolves the public site only on an allowed miss (null when it is not registered: unknown).
 * Throws when the lookup itself fails; the caller answers 503.
 */
export async function assetLinksHost(
  request: HeaderSource,
  slug: string,
  site: () => Promise<ClubCorePublicSite | null>,
): Promise<'known' | 'unknown' | 'refused'> {
  try {
    const known = await store().read(slug, async () => {
      if (!(await lookupAllowed(request))) throw new LookupRefused()
      const resolved = await site()
      return resolved && (await resolved.isKnownHost(slug)) ? true : null
    })
    return known ? 'known' : 'unknown'
  } catch (error: unknown) {
    if (!(error instanceof LookupRefused)) throw error
    logger.info('Asset links lookups over the per-client limit; answered 404', {
      keyPrefix: ASSET_LINKS_HOST_LOOKUP_LIMIT.keyPrefix,
    })
    return 'refused'
  }
}
