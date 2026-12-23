// `activities.publicSchedule` (club spec DD-28, DD-29, REQ-025; #91): the schedule of the public groups on a section's
// public page, registered as an optional DI provider `club_core` reads with `hasRegistration`
// (`club_core/services/public-blocks.ts`). `club_core` calls it only for a club that publishes `description_schedule`,
// inside the tenant and organization its slug lookup found, and passes the public section; `groups` names the public
// groups among it. The club page no longer lists one-off events: they moved to P-06 (`activities.publicEvents`, #263). Every query carries that
// scope. A guest gets days, times, places, dates and cancellations — never a roster, a participant or a coach.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { calendarDateInZone } from '@vereino/core'
import type { PublicBlockProvider, PublicSectionBlockContext } from '../../club_core/services/public-blocks'
import { Activity, Occurrence } from '../data/entities'
import {
  groupSeriesPlaceIds,
  publicScheduleBlock,
  type PublicGroupPlaceIds,
  type PublicScheduleBlock,
  type PublicSeriesRow,
  type PublicSessionRow,
} from '../lib/public-schedule'
import { storedVenue } from '../lib/venue'
import { clubTimeZone, findPlaces, publicGroups, type ActivitiesScope } from './directory'

export const ACTIVITIES_PUBLIC_SCHEDULE = 'activities.publicSchedule' as const

/** The response key of the block on the section page. */
export const PUBLIC_SCHEDULE_KEY = 'schedule'

/** Upper bound of the session rows one page reads (16 weeks of a few series per group). */
const SESSION_READ_LIMIT = 1000

async function placeNames(
  container: AwilixContainer,
  scope: ActivitiesScope,
  ids: readonly string[],
): Promise<Map<string, string>> {
  const places = await findPlaces(container, scope, [...new Set(ids)])
  return new Map([...places.values()].map((place) => [place.id, place.name]))
}

/** The future sessions of `activityIds`, in start order. */
async function futureSessions(
  em: EntityManager,
  scope: ActivitiesScope,
  activityIds: readonly string[],
  now: Date,
): Promise<PublicSessionRow[]> {
  const rows = await em.find(
    Occurrence,
    { ...scope, activityId: { $in: [...activityIds] }, startAt: { $gte: now }, deletedAt: null },
    {
      fields: ['id', 'activityId', 'groupId', 'startAt', 'endAt', 'placeId', 'venueName', 'venueAddress', 'status'],
      orderBy: { startAt: 'asc', id: 'asc' },
      limit: SESSION_READ_LIMIT,
    },
  )
  return rows.map((row) => ({
    activityId: row.activityId,
    groupId: row.groupId,
    startAt: row.startAt,
    endAt: row.endAt,
    placeId: row.placeId,
    venue: storedVenue(row),
    status: row.status,
  }))
}

/**
 * The provider of `activities.publicSchedule`: the section page's block, and (#1891) the club places of each public
 * group's regular series by id, for `enrolment.publicFinder`'s read contract. `groupPlaceIds` has the block's own
 * terms (the caller has checked the club publishes `description_schedule`); it returns ids only, published or not.
 */
export type PublicScheduleProvider = PublicBlockProvider & {
  sectionBlock(ctx: PublicSectionBlockContext): Promise<PublicScheduleBlock | null>
  groupPlaceIds(ctx: PublicSectionBlockContext): Promise<PublicGroupPlaceIds[]>
}

/** The active regular series of `groupIds` that have not ended before `today`, as the block reads them. */
async function regularSeries(
  em: EntityManager,
  scope: ActivitiesScope,
  groupIds: readonly string[],
  today: string,
): Promise<PublicSeriesRow[]> {
  const rows = await em.find(
    Activity,
    {
      ...scope,
      groupId: { $in: [...groupIds] },
      recurrenceRule: { $ne: null },
      isActive: true,
      deletedAt: null,
      $or: [{ endsOn: null }, { endsOn: { $gte: today } }],
    },
    {
      fields: [
        'id',
        'groupId',
        'recurrenceRule',
        'startsOn',
        'endsOn',
        'defaultStartTime',
        'defaultEndTime',
        'defaultPlaceId',
      ],
      orderBy: { defaultStartTime: 'asc', id: 'asc' },
    },
  )
  return rows.map((row) => ({
    id: row.id,
    groupId: row.groupId,
    recurrenceRule: row.recurrenceRule ?? null,
    startsOn: row.startsOn,
    endsOn: row.endsOn ?? null,
    defaultStartTime: row.defaultStartTime,
    defaultEndTime: row.defaultEndTime,
    defaultPlaceId: row.defaultPlaceId,
  }))
}

export function createPublicSchedule(container: AwilixContainer): PublicScheduleProvider {
  /** The section's public groups and their regular series; null without a public group. */
  async function sectionSeries(ctx: PublicSectionBlockContext) {
    const scope = { tenantId: ctx.tenantId, organizationId: ctx.organizationId }
    const groups = await publicGroups(container, scope, [ctx.sectionId])
    if (groups.length === 0) return null
    const groupIds = groups.map((group) => group.id)
    const em = container.resolve<EntityManager>('em').fork()
    const timeZone = await clubTimeZone(container, scope)
    const now = new Date()
    const series = await regularSeries(em, scope, groupIds, calendarDateInZone(now, timeZone))
    return { scope, groupIds, em, timeZone, now, series }
  }

  return {
    block: 'description_schedule',
    key: PUBLIC_SCHEDULE_KEY,

    async sectionBlock(ctx: PublicSectionBlockContext): Promise<PublicScheduleBlock | null> {
      const found = await sectionSeries(ctx)
      if (!found || found.series.length === 0) return null
      const { scope, groupIds, em, timeZone, now, series } = found
      const sessions = await futureSessions(
        em,
        scope,
        series.map((row) => row.id),
        now,
      )
      const places = await placeNames(
        container,
        scope,
        [...series.map((row) => row.defaultPlaceId), ...sessions.map((row) => row.placeId)].filter(
          (id): id is string => id !== null,
        ),
      )
      return publicScheduleBlock(groupIds, series, sessions, places, timeZone)
    },

    async groupPlaceIds(ctx: PublicSectionBlockContext): Promise<PublicGroupPlaceIds[]> {
      const found = await sectionSeries(ctx)
      return found ? groupSeriesPlaceIds(found.groupIds, found.series) : []
    },
  }
}
