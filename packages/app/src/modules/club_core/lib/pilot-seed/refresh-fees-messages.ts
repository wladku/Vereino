// Steps 7 and 8 of a pilot club refresh (pilot club refresh spec PF-REQ-08, PF-REQ-09, *Proposed Solution* 4.8–4.9;
// #1608, phase 2), planned from the facts, each only when it is missing:
// - fees: the anchor's month is generated when it has no month's generation (an undone one counts, as for the daily
//   job) and the club has a fee; when the previous month's live generation is fully open (no payment on any of its
//   charges), its charges are paid in the month's first ten days except those of three persons drawn from the anchor's
//   month, never a ward of the test parent;
// - messages: a found group whose newest thread is older than the last 7 days gets one thread by the test coach, dated
//   the anchor day at 09:00 (or the run's instant when the run is earlier), with the participants a group thread has:
//   the group's participants on the anchor day, their guardians and the group's coaches.
// Pure: the facts carry the clock.
import { addCalendarDays, normalizeLocalTime, zonedInstant, type CalendarDate } from '@vereino/core'
import type {
  PilotRefreshFacts,
  PilotRefreshFees,
  PilotRefreshGroup,
  PilotRefreshPayment,
  PilotRefreshSeries,
  PilotRefreshThread,
  PilotRefreshThreadReason,
} from '@/modules/foundation'
import { refreshThreadText } from './messages'
import { PILOT_TRANSFER_SHARE, PILOT_UNPAID_CHARGES, periodOf, previousPeriod } from './money'
import { pickIndex, seededRng, type Rng } from './names'

/** A group with a thread dated in the last days (the anchor day included) gets no new one. */
export const REFRESH_THREAD_FRESH_DAYS = 7
/** The wall time of a refresh thread on the anchor day. */
export const REFRESH_THREAD_TIME = '09:00'
/** The refresh pays the previous month in its first ten days. */
const PAID_IN_FIRST_DAYS = 10

type Keyer = (...parts: string[]) => string

/**
 * The persons whose previous month's charges stay unpaid: `count` distinct debtors drawn by `rng`, never a ward of the
 * test parent, in the order of their first charge.
 */
export function refreshUnpaidPersons(
  rng: Rng,
  personIds: readonly string[],
  testParentWardIds: readonly string[],
  count: number,
): string[] {
  const unique = [...new Set(personIds)]
  const testWards = new Set(testParentWardIds)
  const pool = unique.filter((personId) => !testWards.has(personId))
  const chosen = new Set<string>()
  while (chosen.size < count && pool.length > 0) chosen.add(pool.splice(pickIndex(rng, pool.length), 1)[0])
  return unique.filter((personId) => chosen.has(personId))
}

/** Step 7: this month's generation and, for a fully open previous month, its payments except three persons. */
export function refreshFees(facts: PilotRefreshFacts, key: Keyer): PilotRefreshFees {
  const current = periodOf(facts.anchorDate)
  const previous = previousPeriod(current)
  const generation =
    facts.hasFees && !facts.generatedPeriods.includes(current)
      ? { key: key('generation', current), period: current }
      : null
  const month = facts.previousMonth
  const fullyOpen = month !== null && month.charges.length > 0 && month.charges.every((charge) => !charge.paid)
  if (!fullyOpen) return { generation, payments: [], unpaidPersonIds: [] }
  const rng = seededRng(`refresh:${current}:fees`)
  const debtors = month.charges.flatMap((charge) => (charge.personId ? [charge.personId] : []))
  const unpaid = refreshUnpaidPersons(rng, debtors, facts.testParentWardIds, PILOT_UNPAID_CHARGES)
  const payments: PilotRefreshPayment[] = month.charges
    .filter((charge) => !charge.personId || !unpaid.includes(charge.personId))
    .map((charge) => {
      const method = rng() < PILOT_TRANSFER_SHARE ? 'transfer' : 'cash'
      const day = String(pickIndex(rng, PAID_IN_FIRST_DAYS) + 1).padStart(2, '0')
      return {
        key: key('payment', charge.id),
        chargeId: charge.id,
        method,
        paidOn: `${previous}-${day}`,
        reference: method === 'transfer' ? `Składka ${previous}` : null,
      }
    })
  return { generation, payments, unpaidPersonIds: unpaid }
}

/** The participants of a group thread by `authorId`: the author, the group's participants and their guardians, its coaches. */
export function refreshThreadParticipants(
  group: Pick<PilotRefreshGroup, 'coachIds'>,
  participantIds: readonly string[],
  guardiansOf: Readonly<Record<string, string[]>>,
  authorId: string,
): PilotRefreshThread['participants'] {
  const rows = new Map<string, Set<PilotRefreshThreadReason>>()
  const add = (personId: string, reason: PilotRefreshThreadReason) => {
    // The author is no recipient of their own thread.
    if (personId === authorId && reason !== 'author') return
    rows.set(personId, (rows.get(personId) ?? new Set()).add(reason))
  }
  add(authorId, 'author')
  for (const personId of participantIds) {
    add(personId, 'participant')
    for (const guardianId of guardiansOf[personId] ?? []) add(guardianId, 'guardian')
  }
  for (const coachId of group.coachIds) add(coachId, 'coach')
  return [...rows].map(([personId, reasons]) => ({ personId, reasons: [...reasons].sort() }))
}

/** Step 8: one thread by the test coach for each found group without a thread from the last 7 days. */
export function refreshThreads(
  facts: PilotRefreshFacts,
  found: readonly (PilotRefreshGroup & { seriesRow: Pick<PilotRefreshSeries, 'sectionId'> })[],
  input: {
    key: Keyer
    testCoachId: string
    participantsOn: (group: PilotRefreshGroup, date: CalendarDate) => string[]
  },
): PilotRefreshThread[] {
  const anchor = facts.anchorDate
  const freshFrom = addCalendarDays(anchor, -REFRESH_THREAD_FRESH_DAYS)
  const planned = zonedInstant(anchor, normalizeLocalTime(REFRESH_THREAD_TIME), facts.timeZone).toISOString()
  // A nightly run before 09:00 dates the thread at its own instant, never in the future.
  const at = planned < facts.now ? planned : facts.now
  return found
    .filter((group) => {
      const last = facts.lastThreadDateOf[group.id]
      return last === undefined || last < freshFrom
    })
    .map((group) => ({
      key: input.key('thread', group.id),
      groupId: group.id,
      sectionId: group.seriesRow.sectionId,
      authorPersonId: input.testCoachId,
      ...refreshThreadText(group.name, anchor),
      at,
      participants: refreshThreadParticipants(
        group,
        input.participantsOn(group, anchor),
        facts.guardiansOf,
        input.testCoachId,
      ),
    }))
}
