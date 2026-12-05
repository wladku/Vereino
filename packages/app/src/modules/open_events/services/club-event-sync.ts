// Keeps an open event in step with its club event (open tournaments spec DD-OE03, *Events* → `activities.club_event.*`;
// #1111): the cached start and end follow the facts, and a cancelled club event marks the open event cancelled, which
// closes its sign-up block at once. Phase 2 adds the entries (cancelled, e-mailed) to the cancellation. Idempotent: a
// repeated delivery writes the same values.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { OpenEvent } from '../data/entities'
import { clubEventFact, type OpenEventsScope } from './directory'

const sameTime = (a: Date | null | undefined, b: Date | null): boolean =>
  (a?.getTime() ?? null) === (b?.getTime() ?? null)

export async function syncClubEvent(
  container: AwilixContainer,
  scope: OpenEventsScope,
  clubEventId: string,
): Promise<void> {
  const em = container.resolve<EntityManager>('em').fork()
  const row = await em.findOne(OpenEvent, { ...scope, clubEventId, deletedAt: null })
  if (!row) return
  const fact = await clubEventFact(container, scope, clubEventId, em)
  const startsAt = fact?.startsAt ? new Date(fact.startsAt) : null
  const endsAt = fact?.endsAt ? new Date(fact.endsAt) : null
  const cancelled = !fact || fact.status === 'cancelled'
  let changed = false
  if (!sameTime(row.eventStartsAt, startsAt) || !sameTime(row.eventEndsAt, endsAt)) {
    row.eventStartsAt = startsAt
    row.eventEndsAt = endsAt
    changed = true
  }
  if (cancelled !== Boolean(row.cancelledAt)) {
    // The undo of a cancellation restores the club event, and its sign-up settings with it.
    row.cancelledAt = cancelled ? new Date() : null
    changed = true
  }
  // A cache refresh, not an edit: the organiser's version (`updated_at`) stays.
  if (changed) {
    await em.nativeUpdate(
      OpenEvent,
      { id: row.id, ...scope },
      { eventStartsAt: row.eventStartsAt, eventEndsAt: row.eventEndsAt, cancelledAt: row.cancelledAt },
    )
  }
}
