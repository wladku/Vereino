// The organiser's list of club events (open tournaments spec M-OE1, `GET /api/open_events/events`; #1111): upcoming
// events first by start (events without a start at the end of them), then past events from the latest. Pure; the
// route reads the facts and the open event rows. List shape `{ items, total, page, pageSize, totalPages }` (S6.4).

export type DatedEvent = { id: string; startsAt: string | null; endsAt: string | null }

/** An event is upcoming until it ends; an event without parts has no end and counts as upcoming. */
export function isUpcoming(event: DatedEvent, now: Date): boolean {
  return event.endsAt === null || Date.parse(event.endsAt) >= now.getTime()
}

function byStart(a: DatedEvent, b: DatedEvent): number {
  if (a.startsAt === b.startsAt) return a.id.localeCompare(b.id)
  if (a.startsAt === null) return 1
  if (b.startsAt === null) return -1
  return Date.parse(a.startsAt) - Date.parse(b.startsAt)
}

export function orderEvents<T extends DatedEvent>(events: readonly T[], now: Date): T[] {
  const upcoming = events.filter((event) => isUpcoming(event, now)).sort(byStart)
  const past = events.filter((event) => !isUpcoming(event, now)).sort((a, b) => byStart(b, a))
  return [...upcoming, ...past]
}

export type Page<T> = { items: T[]; total: number; page: number; pageSize: number; totalPages: number }

/** The row offset of a 1-based `page`. */
export function pageOffset(page: number, pageSize: number): number {
  return (page - 1) * pageSize
}

/** A page whose `items` were already cut (by the database), with the `total` of the whole list. */
export function pageFrom<T>(items: readonly T[], total: number, page: number, pageSize: number): Page<T> {
  return { items: [...items], total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) }
}

/** One page of `items` (1-based `page`). */
export function pageOf<T>(items: readonly T[], page: number, pageSize: number): Page<T> {
  const start = pageOffset(page, pageSize)
  return pageFrom(items.slice(start, start + pageSize), items.length, page, pageSize)
}
