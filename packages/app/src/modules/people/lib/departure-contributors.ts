// Which departure contributors take part, and in which order (people life-cycle spec DD-L03; #1410). The modules of
// `DEPARTURE_CONTRIBUTOR_MODULES` (`people/services/departure.ts`) come first, in that list's order, exactly as before;
// then every further module that registered a contributor under the same token convention `people.departure.<module>`
// (an optional module, enabled only in some builds or for some clubs), sorted by module id. Pure: the caller passes the
// registered DI token names.

/** The DI token prefix of a departure contributor: `people.departure.<module>`. */
export const DEPARTURE_CONTRIBUTOR_TOKEN_PREFIX = 'people.departure.'

/** A module id as `src/modules.ts` names it (`club_core`); anything else under the prefix is no contributor. */
const MODULE_ID = /^[a-z][a-z0-9_]*$/

/** The DI token of a module's contributor, e.g. `people.departure.groups`. */
export function departureContributorTokenOf(module: string): string {
  return `${DEPARTURE_CONTRIBUTOR_TOKEN_PREFIX}${module}`
}

/**
 * The modules outside `listed` that registered a contributor, sorted by module id (stable across builds and
 * registration order). A token whose suffix is no module id (`people.departure.a.b`, `people.departure.`) is ignored.
 */
export function extraDepartureContributorModules(
  registeredTokens: Iterable<string>,
  listed: readonly string[],
): string[] {
  const known = new Set(listed)
  const extra = new Set<string>()
  for (const token of registeredTokens) {
    if (!token.startsWith(DEPARTURE_CONTRIBUTOR_TOKEN_PREFIX)) continue
    const moduleId = token.slice(DEPARTURE_CONTRIBUTOR_TOKEN_PREFIX.length)
    if (!MODULE_ID.test(moduleId) || known.has(moduleId)) continue
    extra.add(moduleId)
  }
  // Module ids are ASCII, so the default code-unit order is the same in every locale.
  return [...extra].sort()
}
