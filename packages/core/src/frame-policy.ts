// Per-route framing seam (#1895, epic #1840). Every page answers `X-Frame-Options: SAMEORIGIN` and
// `frame-ancestors 'self'`, so no other site may show it in a frame. Only a page under the reserved path namespace
// `/embed` may be framed by other origins, and only by the origins the module that declares the route resolves for that
// request. The app's config leaves `X-Frame-Options` off that namespace and `src/proxy.ts` decides it per request: with
// a non-empty list, `frame-ancestors 'self' <origins>` and no `X-Frame-Options`; with an empty list, a refused list, a
// failure, a timeout or no declaration, `SAMEORIGIN` as everywhere else.
//
// The proxy cannot read the module registry (it runs before bootstrap), so the Node server installs one resolver at
// start (`installFrameAncestorsResolver`, from `src/instrumentation.ts`) and the proxy asks it through `globalThis`;
// without one every request keeps `SAMEORIGIN`. Pure apart from that one global slot.

/** The path namespace whose pages a module may make embeddable; nothing outside it is ever framed by another origin. */
export const EMBED_PATH_PREFIX = '/embed'

/** The most origins one request may allow; a longer list is refused as a whole. */
export const MAX_FRAME_ANCESTOR_ORIGINS = 32

/** How long the proxy waits for the module's answer before it keeps `SAMEORIGIN`. */
export const FRAME_ANCESTORS_TIMEOUT_MS = 2_000

const HOSTNAME = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*|\[[0-9a-f:.]+\])$/

const RESOLVER_KEY = '__vereinoFrameAncestorsResolver__'

/** What the resolver learns about the request: its path and its `Host` header. */
export type FrameAncestorsRequest = { pathname: string; hostHeader: string | null }

/** Answers the origins that may frame the request; anything but a valid list keeps `SAMEORIGIN`. */
export type FrameAncestorsResolver = (request: FrameAncestorsRequest) => unknown

/** Whether `pathname` lies in the embeddable namespace (`/embed` or below it). */
export function isEmbedPath(pathname: string): boolean {
  return pathname === EMBED_PATH_PREFIX || pathname.startsWith(`${EMBED_PATH_PREFIX}/`)
}

function isLoopbackHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname.endsWith('.localhost') || hostname === '127.0.0.1' || hostname === '[::1]'
}

/**
 * `value` as a CSP origin source (`https://host[:port]`, lower case), or null when it is not exactly one origin: no
 * path, query, fragment, credentials, wildcard, keyword or scheme other than `https:` (`http:` only for a loopback host).
 * The value must already be written as its origin (a trailing slash aside), so an IDN host is given in punycode.
 */
export function frameAncestorOrigin(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const raw = value.trim().toLowerCase().replace(/\/$/, '')
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return null
  }
  // The URL parser keeps `*` and `;` in a host: only DNS labels, an IPv4 address or a bracketed IPv6 address pass.
  if (url.origin !== raw || !HOSTNAME.test(url.hostname)) return null
  if (url.protocol === 'https:') return url.origin
  if (url.protocol === 'http:' && isLoopbackHost(url.hostname)) return url.origin
  return null
}

/**
 * The origins of `value` without duplicates, or an empty list when `value` is not an array, holds an entry that is not
 * an origin ({@link frameAncestorOrigin}) or holds more than {@link MAX_FRAME_ANCESTOR_ORIGINS} entries: a list with a
 * single wrong entry is refused as a whole, never trimmed to its valid part.
 */
export function frameAncestorOrigins(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > MAX_FRAME_ANCESTOR_ORIGINS) return []
  const origins: string[] = []
  for (const entry of value) {
    const origin = frameAncestorOrigin(entry)
    if (origin === null) return []
    if (!origins.includes(origin)) origins.push(origin)
  }
  return origins
}

/** Installs (or, with null, removes) the process's resolver; called once by the Node server at start. */
export function installFrameAncestorsResolver(resolver: FrameAncestorsResolver | null): void {
  ;(globalThis as Record<string, unknown>)[RESOLVER_KEY] = resolver
}

/**
 * The origins that may frame this request: always empty outside {@link EMBED_PATH_PREFIX}, without an installed
 * resolver, when the resolver throws, rejects or does not answer within `timeoutMs`, and when its answer is not a valid
 * list ({@link frameAncestorOrigins}).
 */
export async function requestFrameAncestors(
  request: FrameAncestorsRequest,
  timeoutMs: number = FRAME_ANCESTORS_TIMEOUT_MS,
): Promise<string[]> {
  if (!isEmbedPath(request.pathname)) return []
  const resolver = (globalThis as Record<string, unknown>)[RESOLVER_KEY]
  if (typeof resolver !== 'function') return []
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<unknown>((resolve) => {
    timer = setTimeout(() => {
      resolve(null)
    }, timeoutMs)
  })
  const answer = await Promise.race([
    new Promise<unknown>((resolve) => {
      resolve((resolver as FrameAncestorsResolver)(request))
    }).catch(() => null),
    timeout,
  ])
  clearTimeout(timer)
  return frameAncestorOrigins(answer)
}

/** The framing headers of a page response. */
export type FramePolicy = {
  /** Origins for `frame-ancestors` besides `'self'`. */
  frameAncestorOrigins: string[]
  /** The `X-Frame-Options` value to send, or null to send none. */
  xFrameOptions: 'SAMEORIGIN' | null
}

/**
 * The framing headers of a page: the allowed origins without `X-Frame-Options` when the request was granted any, else
 * `SAMEORIGIN`. On the development server that lets local tools on loopback ports frame the app (`loopbackOrigins`),
 * those origins are added and no `X-Frame-Options` is sent, as the app's config does for every route there.
 */
export function framePolicy(input: {
  granted: readonly string[]
  loopbackOrigins: readonly string[] | null
}): FramePolicy {
  if (input.loopbackOrigins !== null) {
    return { frameAncestorOrigins: [...new Set([...input.loopbackOrigins, ...input.granted])], xFrameOptions: null }
  }
  if (input.granted.length > 0) return { frameAncestorOrigins: [...input.granted], xFrameOptions: null }
  return { frameAncestorOrigins: [], xFrameOptions: 'SAMEORIGIN' }
}
