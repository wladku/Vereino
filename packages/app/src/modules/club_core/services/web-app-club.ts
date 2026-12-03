// The public identity of the club a sessionless address installs (#1060): its name, colour and logo id while it publishes
// its page, else null. Read through the approved public slug lookup of `clubCorePublicSite` (D-024/D-026), and kept per
// slug for `WEB_APP_CLUB_TTL_MS` (`lib/slug-cache.ts`), so the manifest, the app icons and the theme colour of every page
// on a club address no longer run the lookup on each request. Only public values are kept, under the globally unique
// public slug. One store per process (on `globalThis`), so the API routes and the page layout share it. A failed read is
// not kept; the caller answers with Vereino's identity as before. Changes to a club show within the window.
import { WEB_APP_CLUB_MAX_ENTRIES, WEB_APP_CLUB_TTL_MS, createSlugCache, type SlugCache } from '../lib/slug-cache'
import { publicLogoVersion } from '../lib/web-app'
import type { ClubCorePublicSite } from './public-site'

export type WebAppClub = { name: string; accentColor: string | null; logoId: string | null }

const STORE = Symbol.for('vereino.club_core.webAppClubs')

function store(): SlugCache<WebAppClub | null> {
  const holder = globalThis as { [STORE]?: SlugCache<WebAppClub | null> }
  holder[STORE] ??= createSlugCache<WebAppClub | null>({
    ttlMs: WEB_APP_CLUB_TTL_MS,
    maxEntries: WEB_APP_CLUB_MAX_ENTRIES,
  })
  return holder[STORE]
}

/**
 * The publishing club `slug` names, or null. `site` resolves the public site only on a miss (null when it is not
 * registered), so a kept slug costs no container and no query.
 */
export function webAppClub(slug: string, site: () => Promise<ClubCorePublicSite | null>): Promise<WebAppClub | null> {
  return store().read(slug, async () => {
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
