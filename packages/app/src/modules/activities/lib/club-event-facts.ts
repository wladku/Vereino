// The span of a club event (open tournaments spec DD-OE03, Q-OE03; #1111): `ClubEvent` has no dates of its own, so its
// start and end are the earliest start and the latest end of its live parts — an open part's own times, a group part's
// one-off session — as the public tournament page computes its dates. Pure; `services/club-event-facts.ts` reads the
// rows.

/** A live part of a club event: its one-off activity, or an open part's own times. */
export type SpanPart = { activityId: string | null; startsAt: Date | null; endsAt: Date | null }

/** The one-off session of a part's activity. */
export type SpanSession = { startAt: Date; endAt: Date }

export type ClubEventSpan = { startsAt: Date | null; endsAt: Date | null }

/** The earliest start and latest end of the parts that have times; both null when no part has any. */
export function clubEventSpan(
  parts: readonly SpanPart[],
  sessionsByActivity: ReadonlyMap<string, SpanSession>,
): ClubEventSpan {
  let startsAt: Date | null = null
  let endsAt: Date | null = null
  for (const part of parts) {
    const session = part.activityId ? sessionsByActivity.get(part.activityId) : undefined
    const start = part.activityId ? session?.startAt : part.startsAt
    const end = part.activityId ? session?.endAt : part.endsAt
    if (!start || !end) continue
    if (!startsAt || start < startsAt) startsAt = start
    if (!endsAt || end > endsAt) endsAt = end
  }
  return { startsAt, endsAt }
}
