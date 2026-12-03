// `activities.clubEventFacts` (open tournaments spec DD-OE03, Q-OE03 default applied 2026-12-03 on #1080; #1111): the
// facts of club events another module needs without reading `activities` tables — `open_events` attaches sign-up
// settings to a club event, checks that it is public and planned, caches its start and end, and finds the event of a
// public page by its slug. Read only, in the caller's tenant and organization: an id or a slug of another club, a
// removed event or an unknown one is simply missing from the answer. `startsAt` / `endsAt` are the earliest start and
// the latest end of the event's live parts (`lib/club-event-facts.ts`). The consumer resolves the token with
// `hasRegistration`, so `activities` stays optional for it.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { Activity, ClubEvent, ClubEventPart, Occurrence } from '../data/entities'
import { clubEventSpan, type SpanSession } from '../lib/club-event-facts'
import { isClubEventSlug, type ClubEventStatus } from '../lib/club-events'
import type { ActivitiesScope } from './directory'

/** The DI token `open_events` resolves. */
export const ACTIVITIES_CLUB_EVENT_FACTS = 'activities.clubEventFacts'

/** The most events one read without ids or a slug returns (newest first). */
export const CLUB_EVENT_FACTS_MAX = 500

export type ClubEventFact = {
  id: string
  publicSlug: string
  isPublic: boolean
  name: string
  /** Null for a whole-club event. */
  sectionId: string | null
  status: ClubEventStatus
  /** The earliest start of a live part (ISO), or null while the event has no part with times. */
  startsAt: string | null
  /** The latest end of a live part (ISO), or null. */
  endsAt: string | null
  placeId: string
}

/** `ids` names events; `slug` names one event by its public slug; neither lists the club's live events. */
export type ClubEventFactsQuery = { ids?: readonly string[]; slug?: string }

export type ClubEventFactsContract = {
  facts(scope: ActivitiesScope, query: ClubEventFactsQuery, em?: EntityManager): Promise<ClubEventFact[]>
  /** The club event a session belongs to through its part's one-off activity, or null (#1111). */
  clubEventOfOccurrence(scope: ActivitiesScope, occurrenceId: string, em?: EntityManager): Promise<string | null>
}

async function spans(
  em: EntityManager,
  scope: ActivitiesScope,
  eventIds: readonly string[],
): Promise<Map<string, { startsAt: Date | null; endsAt: Date | null }>> {
  const parts = await em.find(
    ClubEventPart,
    { ...scope, clubEventId: { $in: [...eventIds] }, deletedAt: null },
    { fields: ['id', 'clubEventId', 'activityId', 'startsAt', 'endsAt'] },
  )
  const activityIds = parts.flatMap((part) => (part.activityId ? [part.activityId] : []))
  const sessions =
    activityIds.length > 0
      ? await em.find(
          Occurrence,
          { ...scope, activityId: { $in: activityIds }, deletedAt: null },
          { fields: ['id', 'activityId', 'startAt', 'endAt'] },
        )
      : []
  const byActivity = new Map<string, SpanSession>(sessions.map((row) => [row.activityId, row]))
  const result = new Map<string, { startsAt: Date | null; endsAt: Date | null }>()
  for (const id of eventIds) {
    const own = parts
      .filter((part) => part.clubEventId === id)
      .map((part) => ({
        activityId: part.activityId ?? null,
        startsAt: part.startsAt ?? null,
        endsAt: part.endsAt ?? null,
      }))
    result.set(id, clubEventSpan(own, byActivity))
  }
  return result
}

export function createClubEventFacts(container: AwilixContainer): ClubEventFactsContract {
  const emOf = (em?: EntityManager) => em ?? container.resolve<EntityManager>('em').fork()
  return {
    async facts(scope, query, em) {
      const reader = emOf(em)
      const where: Record<string, unknown> = { ...scope, deletedAt: null }
      if (query.ids !== undefined) {
        const ids = [...new Set(query.ids)]
        if (ids.length === 0) return []
        where.id = { $in: ids }
      }
      if (query.slug !== undefined) {
        if (!isClubEventSlug(query.slug)) return []
        where.publicSlug = query.slug
      }
      const rows = await reader.find(ClubEvent, where, {
        orderBy: { createdAt: 'desc', id: 'asc' },
        limit: CLUB_EVENT_FACTS_MAX,
      })
      if (rows.length === 0) return []
      const dated = await spans(
        reader,
        scope,
        rows.map((row) => row.id),
      )
      return rows.map((row) => {
        const span = dated.get(row.id)
        return {
          id: row.id,
          publicSlug: row.publicSlug,
          isPublic: row.isPublic,
          name: row.name,
          sectionId: row.sectionId ?? null,
          status: row.status,
          startsAt: span?.startsAt ? span.startsAt.toISOString() : null,
          endsAt: span?.endsAt ? span.endsAt.toISOString() : null,
          placeId: row.placeId,
        }
      })
    },
    async clubEventOfOccurrence(scope, occurrenceId, em) {
      const reader = emOf(em)
      const session = await reader.findOne(Occurrence, { id: occurrenceId, ...scope }, { fields: ['id', 'activityId'] })
      if (!session) return null
      const activity = await reader.findOne(
        Activity,
        { id: session.activityId, ...scope },
        { fields: ['id', 'clubEventId'] },
      )
      return activity?.clubEventId ?? null
    },
  }
}
