'use client'
// The levels a group of a section may carry (any-discipline spec REQ-AD05, #1502): the level entries of the section's
// discipline from `GET /api/groups/options/levels?sectionId=`, with the discipline and whether its template has levels.
// Without a section, every level of the club (the group list's filter). One cached query per section.
import { useQuery, type QueryClient } from '@tanstack/react-query'
import { readApiResultOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import { useOrganizationScopeVersion } from '@open-mercato/shared/lib/frontend/useOrganizationScope'

export type SectionLevels = {
  items: { value: string; label: string; discipline: string }[]
  discipline: string | null
  hasLevels: boolean
}

export const SECTION_LEVELS_KEY = 'groups-section-levels'

export async function fetchSectionLevels(sectionId: string | null): Promise<SectionLevels> {
  const query = sectionId ? `?sectionId=${encodeURIComponent(sectionId)}` : ''
  const data = await readApiResultOrThrow<Partial<SectionLevels>>(`/api/groups/options/levels${query}`)
  return { items: data.items ?? [], discipline: data.discipline ?? null, hasLevels: data.hasLevels ?? false }
}

export function sectionLevelsQuery(sectionId: string | null, scopeVersion: number) {
  return {
    queryKey: [SECTION_LEVELS_KEY, sectionId ?? '', scopeVersion] as const,
    queryFn: () => fetchSectionLevels(sectionId),
    staleTime: 30_000,
  }
}

/** The section's levels (every level of the club without a section); `data` stays undefined while loading. */
export function useSectionLevels(sectionId: string | null, enabled = true) {
  const scopeVersion = useOrganizationScopeVersion()
  return useQuery({ ...sectionLevelsQuery(sectionId, scopeVersion), enabled })
}

/** Reads the section's levels through the cache (the picker's `loadOptions`, deduplicated with the hook). */
export function loadSectionLevels(
  client: QueryClient,
  sectionId: string | null,
  scopeVersion: number,
): Promise<SectionLevels> {
  return client.query(sectionLevelsQuery(sectionId, scopeVersion))
}
