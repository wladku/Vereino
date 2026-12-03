// A short-lived, bounded in-memory cache of one public read per club slug (#1060). The sessionless web app routes
// (`manifest.webmanifest`, `app-icon/[size]`) and the theme colour of every page on a club address run the public slug
// lookup (D-024/D-026) on each request; with this cache a slug is looked up at most once per window and process,
// however many requests name it. Concurrent misses of one slug share one load; a load that fails is not kept, so the
// next request tries again. The oldest slug leaves first when the cache is full. Pure: no I/O, the caller passes the
// clock and the loader.

export type SlugCacheOptions = {
  /** How long a loaded value is served, in milliseconds. */
  ttlMs: number
  /** How many slugs are kept at most. */
  maxEntries: number
}

export type SlugCache<T> = {
  /** The value kept for `slug` while it is fresh, else the result of `load` (kept for `ttlMs` once it succeeds). */
  read(slug: string, load: () => Promise<T>, now?: number): Promise<T>
  /** The number of slugs kept now. */
  size(): number
  /** Forgets every slug. */
  clear(): void
}

/** How long the web app identity of a club address is kept: changes to a club show within this time. */
export const WEB_APP_CLUB_TTL_MS = 15_000
/** How many club slugs the web app identity cache keeps per process. */
export const WEB_APP_CLUB_MAX_ENTRIES = 500

export function createSlugCache<T>(options: SlugCacheOptions): SlugCache<T> {
  const entries = new Map<string, { expiresAt: number; value: Promise<T> }>()
  return {
    read(slug, load, now = Date.now()) {
      const kept = entries.get(slug)
      if (kept && kept.expiresAt > now) return kept.value
      entries.delete(slug)
      for (const oldest of entries.keys()) {
        if (entries.size < options.maxEntries) break
        entries.delete(oldest)
      }
      const value = load()
      entries.set(slug, { expiresAt: now + options.ttlMs, value })
      value.catch(() => {
        if (entries.get(slug)?.value === value) entries.delete(slug)
      })
      return value
    },
    size: () => entries.size,
    clear: () => {
      entries.clear()
    },
  }
}
