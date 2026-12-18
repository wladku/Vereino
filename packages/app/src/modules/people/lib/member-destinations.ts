// Module destinations of the `/club` member navigation (#1700, D-067 PC-4). A module declares a page of its own under
// `/club/` from its `di.ts` as a `MemberDestinationDeclaration` under `memberDestinationToken(id)`
// (`people.memberDestination.<id>`), with `registerMemberDestination` (`services/member-destinations.ts`) or a plain
// `asValue`, so it never imports `people`. `GET /api/people/member-destinations` lists the declarations whose features
// the caller holds (any one of them); the shell lists them in More, and a signed-in user linked to no person who holds
// at least one gets the frame with them instead of the "not linked" notice. The label is a key of the module's own
// catalogue. The page behind the entry authorizes itself: an entry only decides what the menu shows.

export const MEMBER_DESTINATION_TOKEN_PREFIX = 'people.memberDestination.'

export type MemberDestinationDeclaration = {
  /** Unique id, e.g. `<module>.<page>`; the DI token's suffix. */
  id: string
  /** A path under `/club/` (no query, no fragment). */
  href: string
  /** The menu label's key in the declaring module's catalogue. */
  labelKey: string
  /** The entry shows when the caller holds any one of these features (at least one). */
  features: readonly string[]
  /** Sort key among module entries (ascending; default 100), then `id`. */
  order?: number
}

export type MemberDestinationItem = { id: string; href: string; labelKey: string }

export function memberDestinationToken(id: string): string {
  return `${MEMBER_DESTINATION_TOKEN_PREFIX}${id}`
}

/** The declaration ids among DI registration names. */
export function memberDestinationIds(registrationNames: readonly string[]): string[] {
  return registrationNames
    .filter((name) => name.startsWith(MEMBER_DESTINATION_TOKEN_PREFIX))
    .map((name) => name.slice(MEMBER_DESTINATION_TOKEN_PREFIX.length))
}

const ID = /^[a-z][a-z0-9_]*(\.[a-z0-9_-]+)+$/
const HREF = /^\/club(\/[a-z0-9][a-z0-9_-]*)+$/
const KEY = /^[a-z][a-z0-9_]*(\.[A-Za-z0-9_]+)+$/
const FEATURE = /^[a-z][a-z0-9_]*(\.[a-z0-9_*]+)+$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Why a declaration may not be listed, or null when it is valid. */
export function memberDestinationProblem(value: unknown): string | null {
  if (!isRecord(value)) return 'declaration'
  const { id, href, labelKey, features, order } = value
  if (typeof id !== 'string' || !ID.test(id)) return 'id'
  if (typeof href !== 'string' || !HREF.test(href)) return 'href'
  if (typeof labelKey !== 'string' || !KEY.test(labelKey)) return 'label_key'
  if (!Array.isArray(features) || features.length === 0) return 'features'
  if (!features.every((feature) => typeof feature === 'string' && FEATURE.test(feature))) return 'features'
  if (order !== undefined && (typeof order !== 'number' || !Number.isFinite(order))) return 'order'
  return null
}

/**
 * The valid declarations registered under their own id whose features the caller holds (any one), in order. `granted`
 * holds the caller's features out of `declaredFeatures`.
 */
export function visibleMemberDestinations(
  declarations: ReadonlyArray<{ id: string; value: unknown }>,
  granted: ReadonlySet<string>,
): MemberDestinationItem[] {
  return declarations
    .flatMap(({ id, value }) => {
      if (memberDestinationProblem(value)) return []
      const declaration = value as MemberDestinationDeclaration
      if (declaration.id !== id || !declaration.features.some((feature) => granted.has(feature))) return []
      return [declaration]
    })
    .sort((a, b) => (a.order ?? 100) - (b.order ?? 100) || a.id.localeCompare(b.id))
    .map(({ id, href, labelKey }) => ({ id, href, labelKey }))
}

/** Every feature a valid declaration names, once: the features the route checks for the caller. */
export function declaredFeatures(declarations: ReadonlyArray<{ value: unknown }>): string[] {
  const features = new Set<string>()
  for (const { value } of declarations) {
    if (memberDestinationProblem(value)) continue
    for (const feature of (value as MemberDestinationDeclaration).features) features.add(feature)
  }
  return [...features]
}
