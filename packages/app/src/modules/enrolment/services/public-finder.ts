// `enrolment.publicFinder` (#1448; owner decision on the issue, 2026-12-11): the `finder` block of the public club page
// P-01 — every public, active group of the club's public sections with the age rule the section's sign-up form applies
// on the same reference date (`publicForm`: the club's `applicationAgeReferenceDay`, DD-J03; the groups' fit rules,
// DD-J04/DD-J05), so the finder and the form never disagree; its regular days and fees from the section page's own
// providers (`activities.publicSchedule`, `payments.publicPrices`), each only while the club publishes its block; and
// the section's sign-up path while the section and the group take applications (D-041, `isOfferedGroup`).
// A `PublicBlockProvider` (`club_core/services/public-blocks.ts`): `club_core` calls it only for a club that publishes
// its page and the `description_schedule` block, inside the tenant and organization its slug lookup found, and passes
// the public sections; every read here carries that scope. Nothing beyond what the section pages already publish.
// The groups come youngest first across sections (`youngestFirstGroups`, #1676).
// The read contract (#1891, E59; owner approval of 2026-12-21; `lib/finder-read.ts`): `read(ctx)` returns, for the one
// club scope of `ctx`, the same groups each with `sectionDiscipline` and `placeIds` (the published club places of its
// regular schedule; never an unpublished place). It is stable for other modules; `clubBlock` is `read` without the two
// fields, so the club page's block is unchanged, and it skips their reads.
import type { AwilixContainer } from 'awilix'
import { DEFAULT_DISCIPLINE } from '@vereino/core'
import type {
  PublicBlockProvider,
  PublicClubBlockContext,
  PublicSectionBlockContext,
} from '../../club_core/services/public-blocks'
import type { PublicFinderBlock } from '../../club_core/lib/public-finder'
import type { PublicGroupPlaceIds, PublicScheduleBlock } from '../../activities/lib/public-schedule'
import type { PublicScheduleProvider } from '../../activities/services/public-schedule'
import type { PublicPricesBlock } from '../../payments/lib/public-prices'
import { ageReferenceDate } from '../lib/age'
import { youngestFirstGroups } from '../lib/finder-order'
import { applyPath } from '../lib/paths'
import {
  clubPageFinderBlock,
  publishedPlaceIdsOf,
  type PublicFinderRead,
  type PublicFinderReadGroup,
} from '../lib/finder-read'
import {
  applicationTargets,
  clubDay,
  enrolmentSettings,
  isOfferedGroup,
  publishedPlaceIds,
  sectionDisciplines,
  type EnrolmentScope,
} from './directory'

export const ENROLMENT_PUBLIC_FINDER = 'enrolment.publicFinder' as const

/** The service under `enrolment.publicFinder`: the club page's block provider and the read contract (#1891). */
export type EnrolmentPublicFinder = PublicBlockProvider & {
  clubBlock(ctx: PublicClubBlockContext): Promise<PublicFinderBlock | null>
  /** The finder of one club scope with each group's `sectionDiscipline` and published `placeIds`; null without groups. */
  read(ctx: PublicClubBlockContext): Promise<PublicFinderRead | null>
}

/** The response key of the block on the club page (`club_core/lib/public-finder.ts` `PUBLIC_FINDER_KEY`). */
const FINDER_KEY = 'finder'

const SCHEDULE_PROVIDER = 'activities.publicSchedule'
const PRICES_PROVIDER = 'payments.publicPrices'

/** The publication block of the club's place pages; without it no place counts as published (#1891). */
const PLACES_BLOCK = 'places_calendar'

/** A section page provider's block for one section, only while it is registered and the club publishes its block. */
async function sectionBlockOf<T>(
  container: AwilixContainer,
  token: string,
  ctx: PublicSectionBlockContext,
): Promise<T | null> {
  if (!container.hasRegistration(token)) return null
  const provider = container.resolve<PublicBlockProvider>(token)
  if (!ctx.publishedBlocks.includes(provider.block) || !provider.sectionBlock) return null
  return ((await provider.sectionBlock(ctx)) as T | null | undefined) ?? null
}

/** The series places of a section's public groups, only while the club publishes the schedule (as `sectionBlockOf`). */
async function sectionPlaceIdsOf(
  container: AwilixContainer,
  ctx: PublicSectionBlockContext,
): Promise<PublicGroupPlaceIds[]> {
  if (!container.hasRegistration(SCHEDULE_PROVIDER)) return []
  const provider = container.resolve<Partial<PublicScheduleProvider>>(SCHEDULE_PROVIDER)
  if (!provider.block || !ctx.publishedBlocks.includes(provider.block) || !provider.groupPlaceIds) return []
  return provider.groupPlaceIds(ctx)
}

export function createPublicFinder(container: AwilixContainer): EnrolmentPublicFinder {
  /** The finder's groups; with the contract fields when `contract` is set, else with empty ones (never returned). */
  async function finder(ctx: PublicClubBlockContext, contract: boolean): Promise<PublicFinderRead | null> {
    if (ctx.sections.length === 0) return null
    const scope: EnrolmentScope = { tenantId: ctx.tenantId, organizationId: ctx.organizationId }
    const settings = await enrolmentSettings(container, scope)
    const referenceDate = ageReferenceDate(clubDay(settings), settings.referenceDay)
    const disciplines = contract
      ? await sectionDisciplines(
          container,
          scope,
          ctx.sections.map((section) => section.id),
        )
      : new Map<string, string>()
    const placesPublished = contract && ctx.publishedBlocks.includes(PLACES_BLOCK)
    const groups: PublicFinderReadGroup[] = []
    const seriesPlaces = new Map<string, string[]>()
    for (const section of ctx.sections) {
      const targets = (
        await applicationTargets(container, scope, { sectionId: section.id, date: referenceDate })
      ).filter((target) => target.isPublic && target.isActive)
      if (targets.length === 0) continue
      const sectionCtx: PublicSectionBlockContext = {
        ...scope,
        clubSlug: ctx.clubSlug,
        publishedBlocks: ctx.publishedBlocks,
        sectionId: section.id,
        sectionSlug: section.slug,
      }
      const [schedule, prices, placeIds] = await Promise.all([
        sectionBlockOf<PublicScheduleBlock>(container, SCHEDULE_PROVIDER, sectionCtx),
        sectionBlockOf<PublicPricesBlock>(container, PRICES_PROVIDER, sectionCtx),
        placesPublished ? sectionPlaceIdsOf(container, sectionCtx) : Promise.resolve([]),
      ])
      for (const item of placeIds) seriesPlaces.set(item.groupId, item.placeIds)
      const seriesByGroup = new Map((schedule?.groups ?? []).map((item) => [item.groupId, item.series]))
      const feesByGroup = new Map((prices?.groups ?? []).map((item) => [item.groupId, item.fees]))
      for (const target of targets) {
        groups.push({
          id: target.groupId,
          name: target.name,
          kind: target.kind,
          sectionSlug: section.slug,
          ageFrom: target.ageFrom,
          ageTo: target.ageTo,
          ageCategory: target.kind === 'team' ? target.ageCategoryLabel : null,
          fitRule: target.fitRule,
          series: (seriesByGroup.get(target.groupId) ?? []).map((series) => ({
            weekdays: [...series.weekdays],
            startTime: series.startTime,
            endTime: series.endTime,
            place: series.place,
          })),
          fees: (feesByGroup.get(target.groupId) ?? []).map((fee) => ({
            amount: fee.amount,
            currency: fee.currency,
            period: fee.period,
            ...(fee.course ? { course: fee.course } : {}),
          })),
          signUpPath:
            section.acceptsApplications === true && isOfferedGroup(target)
              ? applyPath(ctx.clubSlug, section.slug)
              : null,
          sectionDiscipline: disciplines.get(section.id) ?? DEFAULT_DISCIPLINE,
          placeIds: [],
        })
      }
    }
    if (groups.length === 0) return null
    if (seriesPlaces.size > 0) {
      const published = await publishedPlaceIds(container, scope, [...seriesPlaces.values()].flat())
      for (const group of groups) group.placeIds = publishedPlaceIdsOf(seriesPlaces.get(group.id), published)
    }
    return { referenceDate, groups: youngestFirstGroups(groups) }
  }

  return {
    block: 'description_schedule',
    key: FINDER_KEY,
    async clubBlock(ctx: PublicClubBlockContext): Promise<PublicFinderBlock | null> {
      return clubPageFinderBlock(await finder(ctx, false))
    },
    read(ctx: PublicClubBlockContext): Promise<PublicFinderRead | null> {
      return finder(ctx, true)
    },
  }
}
