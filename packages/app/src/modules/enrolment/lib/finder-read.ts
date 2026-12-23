// The read contract of `enrolment.publicFinder` (#1891, E59; owner approval of 2026-12-21): for one club scope, the
// finder's groups as the public club page lists them, each also with its section's discipline and the published club
// places of its regular schedule. It is additive and stable: a consumer reads `read(ctx)` of the service; the club page
// keeps its `finder` block exactly as before (`clubPageFinderBlock` drops the two fields). Pure; the service passes the
// rows.
import type { CalendarDate } from '@vereino/core'
import type { PublicFinderBlock, PublicFinderGroup } from '../../club_core/lib/public-finder'

/** A finder group with the two contract fields. */
export type PublicFinderReadGroup = PublicFinderGroup & {
  /** The section's discipline (`DISCIPLINE_IDS` of `@vereino/core`). */
  sectionDiscipline: string
  /**
   * The published club places of the group's regular series (live, active, with a public calendar and slug, while
   * the club publishes `places_calendar` and its schedule), once each, in series order; empty otherwise.
   */
  placeIds: string[]
}

/** What `enrolment.publicFinder.read` returns: the reference date and the groups, youngest first. */
export type PublicFinderRead = { referenceDate: CalendarDate; groups: PublicFinderReadGroup[] }

/**
 * The published ones among a group's series places, in their order: none while the club does not publish its places
 * (`published` null), and never a place `club_core` does not report as published.
 */
export function publishedPlaceIdsOf(
  placeIds: readonly string[] | undefined,
  published: ReadonlySet<string> | null,
): string[] {
  if (!placeIds || !published) return []
  return placeIds.filter((id) => published.has(id))
}

/** A contract group as the club page's `finder` block lists it: the block's own fields only, unchanged. */
export function clubPageFinderGroup(group: PublicFinderReadGroup): PublicFinderGroup {
  return {
    id: group.id,
    name: group.name,
    kind: group.kind,
    sectionSlug: group.sectionSlug,
    ageFrom: group.ageFrom,
    ageTo: group.ageTo,
    ageCategory: group.ageCategory,
    fitRule: group.fitRule,
    series: group.series,
    fees: group.fees,
    signUpPath: group.signUpPath,
  }
}

/** The club page's `finder` block from the contract read (null stays null). */
export function clubPageFinderBlock(read: PublicFinderRead | null): PublicFinderBlock | null {
  if (!read) return null
  return { referenceDate: read.referenceDate, groups: read.groups.map(clubPageFinderGroup) }
}
