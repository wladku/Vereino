'use client'
// The age categories a group of a section may carry (any-discipline spec REQ-AD04, #1501): the options of the
// section's discipline, that discipline and the group kinds that may carry one, from
// `GET /api/groups/options/age-categories?sectionId=` (football without a section, as before). The group form's picker,
// its birth-year hint and the public tab's age proposal read them through one cached query per section.
import { useQuery, type QueryClient } from '@tanstack/react-query'
import { readApiResultOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import { useOrganizationScopeVersion } from '@open-mercato/shared/lib/frontend/useOrganizationScope'

export type SectionAgeCategories = {
  items: { id: string; value: string; label: string }[]
  discipline: string
  groupKinds: string[]
}

export const SECTION_AGE_CATEGORIES_KEY = 'groups-section-age-categories'

export async function fetchSectionAgeCategories(sectionId: string | null): Promise<SectionAgeCategories> {
  const query = sectionId ? `?sectionId=${encodeURIComponent(sectionId)}` : ''
  const data = await readApiResultOrThrow<Partial<SectionAgeCategories>>(`/api/groups/options/age-categories${query}`)
  return {
    items: data.items ?? [],
    discipline: data.discipline ?? 'football',
    groupKinds: data.groupKinds ?? ['team'],
  }
}

export function sectionAgeCategoriesQuery(sectionId: string | null, scopeVersion: number) {
  return {
    queryKey: [SECTION_AGE_CATEGORIES_KEY, sectionId ?? '', scopeVersion] as const,
    queryFn: () => fetchSectionAgeCategories(sectionId),
    staleTime: 30_000,
  }
}

/** The section's categories, discipline and kinds; `data` stays undefined while loading. */
export function useSectionAgeCategories(sectionId: string | null) {
  const scopeVersion = useOrganizationScopeVersion()
  return useQuery(sectionAgeCategoriesQuery(sectionId, scopeVersion))
}

/** Reads the section's categories through the cache (the picker's `loadOptions`, deduplicated with the hook). */
export function loadSectionAgeCategories(
  client: QueryClient,
  sectionId: string | null,
  scopeVersion: number,
): Promise<SectionAgeCategories> {
  return client.fetchQuery(sectionAgeCategoriesQuery(sectionId, scopeVersion))
}
