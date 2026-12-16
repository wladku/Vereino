// The order of the class finder's groups on the public club page (#1676): youngest first, as the section page orders
// its cards (`groups/services/public-catalog.ts`). Pure; `services/public-finder.ts` returns the block in this order, so
// every list the finder shows (`finderMatches`, `agelessGroups` of `club_core/lib/public-finder.ts`) follows it.
import { sortYoungestFirst, youngestAge } from '@vereino/core'
import type { PublicFinderGroup } from '../../club_core/lib/public-finder'

/**
 * The groups youngest first: by the youngest age of each group's rule (a "U" range first, else its ages), groups
 * without an age last, then by name and id. Groups of all sections mix, so a parent sees the youngest groups first
 * whichever section they belong to.
 */
export function youngestFirstGroups(groups: readonly PublicFinderGroup[]): PublicFinderGroup[] {
  return sortYoungestFirst(groups, (group) => ({
    youngestAge: youngestAge(group.fitRule?.kind === 'birth_years' ? group.fitRule : null, {
      ageFrom: group.ageFrom,
      ageTo: group.ageTo,
    }),
    name: group.name,
    id: group.id,
  }))
}
