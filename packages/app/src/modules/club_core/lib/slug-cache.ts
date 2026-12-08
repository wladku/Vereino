// A short-lived, bounded in-memory cache of one public read per club slug (#1060). The sessionless web app routes
// (`manifest.webmanifest`, `app-icon/[size]`), the theme colour of every page on a club address and the host's club of
// the server pages (`requestClub()`, #1297) run the public slug
// lookup (D-024/D-026) on each request; with this cache a slug is looked up at most once per window and process,
// however many requests name it. Concurrent misses of one slug share one load; a load that fails is not kept, so the
// next request tries again. Pure: no I/O, the caller passes the clock and the loader.
//
// Two buckets (#1235): a load enters the small bucket of unknown slugs and moves to the bucket of known clubs only once
// it answers with a known value (`isKnown`). Each bucket drops its own oldest slug when full, so a stream of distinct
// slugs that name no club only ever pushes other unknown slugs out and never a real club.

export type SlugCacheOptions<T> = {
  /** How long a loaded value is served, in milliseconds. */
  ttlMs: number
  /** How many known slugs are kept at most. */
  maxEntries: number
  /** How many unknown or still-loading slugs are kept at most; defaults to `maxEntries`. */
  maxUnknownEntries?: number
  /** True for a value that names a real club; defaults to "neither null nor undefined". */
  isKnown?: (value: T) => boolean
}

export type SlugCache<T> = {
  /** The value kept for `slug` while it is fresh, else the result of `load` (kept for `ttlMs` once it succeeds). */
  read(slug: string, load: () => Promise<T>, now?: number): Promise<T>
  /** The value kept for `slug` while it is fresh, else undefined; never loads. */
  peek(slug: string, now?: number): Promise<T> | undefined
  /** The number of slugs kept now, in both buckets. */
  size(): number
  /** The number of known slugs kept now. */
  knownSize(): number
  /** Forgets every slug. */
  clear(): void
}

/** How long the web app identity of a club address is kept: changes to a club show within this time. */
export const WEB_APP_CLUB_TTL_MS = 15_000
/** How many known club slugs the web app identity cache keeps per process. */
export const WEB_APP_CLUB_MAX_ENTRIES = 500
/** How many slugs that name no club (or are still loading) the web app identity cache keeps per process (#1235). */
export const WEB_APP_CLUB_MAX_UNKNOWN_ENTRIES = 100
/**
 * Slug lookups one client may cause outside `/api` (#1235): cache misses of the web app identity per minute and client
 * address. Requests served from the cache are not counted, so a visitor of a few clubs never reaches it.
 */
export const WEB_APP_CLUB_LOOKUP_LIMIT = { points: 60, duration: 60, keyPrefix: 'club_core_slug_lookup' } as const

type Entry<T> = { expiresAt: number; value: Promise<T> }

function isPresent(value: unknown): boolean {
  return value !== null && value !== undefined
}

function makeRoom<T>(bucket: Map<string, Entry<T>>, max: number): void {
  for (const oldest of bucket.keys()) {
    if (bucket.size < max) break
    bucket.delete(oldest)
  }
}

/**
 * The one cache of the process kept under `key` (a `Symbol.for` name) on `holder` (`globalThis` by default), created
 * with `options` on first use, so the API routes and the page layouts of one process share it.
 */
export function processSlugCache<T>(
  key: symbol,
  options: SlugCacheOptions<T>,
  holder: object = globalThis,
): SlugCache<T> {
  const slots = holder as { [key: symbol]: SlugCache<T> | undefined }
  slots[key] ??= createSlugCache<T>(options)
  return slots[key]
}

export function createSlugCache<T>(options: SlugCacheOptions<T>): SlugCache<T> {
  const known = new Map<string, Entry<T>>()
  const unknown = new Map<string, Entry<T>>()
  const maxUnknown = options.maxUnknownEntries ?? options.maxEntries
  const isKnown = options.isKnown ?? isPresent

  function fresh(slug: string, now: number): Entry<T> | undefined {
    const kept = known.get(slug) ?? unknown.get(slug)
    return kept && kept.expiresAt > now ? kept : undefined
  }

  /** True while no newer load of `slug` replaced `entry` (it may have been pushed out of the unknown bucket). */
  function current(slug: string, entry: Entry<T>): boolean {
    const held = known.get(slug) ?? unknown.get(slug)
    return held === undefined || held === entry
  }

  return {
    read(slug, load, now = Date.now()) {
      const kept = fresh(slug, now)
      if (kept) return kept.value
      known.delete(slug)
      unknown.delete(slug)
      makeRoom(unknown, maxUnknown)
      const entry: Entry<T> = { expiresAt: now + options.ttlMs, value: load() }
      unknown.set(slug, entry)
      entry.value.then(
        (value) => {
          if (!isKnown(value) || !current(slug, entry)) return
          unknown.delete(slug)
          makeRoom(known, options.maxEntries)
          known.set(slug, entry)
        },
        () => {
          // A failed load never reached the known bucket.
          if (unknown.get(slug) === entry) unknown.delete(slug)
        },
      )
      return entry.value
    },
    peek: (slug, now = Date.now()) => fresh(slug, now)?.value,
    size: () => known.size + unknown.size,
    knownSize: () => known.size,
    clear: () => {
      known.clear()
      unknown.clear()
    },
  }
}
