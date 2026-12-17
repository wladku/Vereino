// The JSON summary of `club_core seed-pilot` (pilot club seed spec PL-REQ-12; #968): ids from the ledger, names from
// the plan, for the maintainers' pilot guide. Phase 1 carries the club, its section and groups, the test accounts and
// the test children; phase 2 the calendar (past match, unsettled session, upcoming matches, cancelled session, next
// sessions, one-off, outline topics); phase 3 the fees (the two months, the three unpaid children) and the threads;
// the parent lifts demo (#1686) the near away match of group 1 and the seeded offer and request.
// Pure.
import type {
  PilotPlan,
  PilotPlanAccount,
  PilotPlanGroup,
  PilotPlanMatch,
  PilotPlanPerson,
  PilotPlanSlot,
  PilotPlanThread,
  PilotPlanVenue,
  PilotSeedScope,
} from '@/modules/foundation'

/** A session of the calendar in the summary: its group, date, wall times and the seeded occurrence's id. */
export type PilotSummarySession = {
  group: string
  date: string
  start: string
  end: string
  occurrenceId: string | null
}

export type PilotSummary = {
  slug: string
  tenantId: string
  organizationId: string
  anchorDate: string
  placeId: string | null
  sectionId: string | null
  groups: { key: string; name: string; id: string | null; children: number }[]
  testCoach: { name: string; email: string; personId: string | null; userId: string | null }
  testParent: { name: string; email: string; personId: string | null; userId: string | null }
  /** The children of "Rodzic Testowy", with their groups. */
  testChildren: { name: string; group: string; personId: string | null }[]
  pastMatch: PilotSummarySession & { name: string; score: string }
  unsettledSession: PilotSummarySession
  upcomingMatches: (PilotSummarySession & { name: string; confirmByHoursBefore: number })[]
  /** The near away match of the test parent's first child's group, for the lifts demo (#1686). */
  liftsMatch: (PilotSummarySession & { name: string; venue: string }) | null
  /** Whether lifts were switched on, and the seeded offer and request (null ids when not seeded). */
  lifts: { enabled: boolean; offerId: string | null; requestId: string | null }
  cancelledSession: PilotSummarySession & { reason: string }
  /** Each group's next session with the children whose guardian declared an absence. */
  nextSessions: (PilotSummarySession & { absent: string[] })[]
  /** The one-off training tomorrow, when no group trains on the anchor day or the day after. */
  oneOffSession: PilotSummarySession | null
  outlineTopics: { series: string; session: string | null }
  /** The fees of each group and the charges of the two seeded months. */
  fees: {
    previousPeriod: string
    currentPeriod: string
    groups: { group: string; monthlyFee: number; feeId: string | null }[]
    previousPaid: number
    previousUnpaid: number
    currentOpen: number
  }
  /** The children whose previous month's charge is unpaid. */
  unpaidChildren: { name: string; group: string; chargeId: string | null }[]
  /** The group threads of the test coach, with how many follow-ups each has. */
  threads: { group: string; subject: string; followUps: number; threadId: string | null }[]
  announcement: { subject: string; threadId: string | null }
}

/** Builds the summary from the plan and the ledger's ids (`idOf` answers null for a key that was not seeded). */
export function pilotSummary(
  plan: PilotPlan,
  scope: PilotSeedScope,
  idOf: (key: string) => string | null,
): PilotSummary {
  // Every key below is one the plan builder always writes, so the lookups cannot miss.
  const person = (key: string) => plan.persons.find((entry) => entry.key === key) as PilotPlanPerson
  const fullName = (key: string) => `${person(key).firstName} ${person(key).lastName}`
  const account = (personKey: string) => {
    const entry = plan.accounts.find((candidate) => candidate.personKey === personKey) as PilotPlanAccount
    return { name: fullName(personKey), email: entry.email, personId: idOf(personKey), userId: idOf(entry.key) }
  }
  const groupName = (key: string | null) => (plan.groups.find((group) => group.key === key) as PilotPlanGroup).name
  const session = (slot: PilotPlanSlot, idKey = slot.key): PilotSummarySession => ({
    group: groupName(slot.groupKey),
    date: slot.date,
    start: slot.start,
    end: slot.end,
    occurrenceId: idOf(idKey),
  })
  const match = (entry: PilotPlanMatch) => ({ ...session(entry, entry.sessionKey), name: entry.name })
  const { calendar, money } = plan
  const previous = money.charges.filter((charge) => charge.period === money.previousPeriod)
  const thread = (entry: PilotPlanThread) => ({ subject: entry.subject, threadId: idOf(entry.key) })
  const unsettled = calendar.pastSessions.find((entry) => entry.key === calendar.unsettledKey) as PilotPlanSlot
  const pastScore = calendar.pastMatch.score as { home: number; away: number }
  const liftsMatch = calendar.liftsMatches.at(0)
  const venueText = (venue: PilotPlanVenue) => `${venue.name}, ${venue.address}`
  return {
    slug: plan.slug,
    ...scope,
    anchorDate: plan.anchorDate,
    placeId: idOf(plan.mainPlace.key),
    sectionId: idOf(plan.section.key),
    groups: plan.groups.map((group) => ({
      key: group.key,
      name: group.name,
      id: idOf(group.key),
      children: plan.persons.filter((entry) => entry.groupKey === group.key).length,
    })),
    testCoach: account('person:test_coach'),
    testParent: account('person:test_parent'),
    testChildren: plan.guardianships
      .filter((guardianship) => guardianship.guardianKey === 'person:test_parent')
      .map((guardianship) => ({
        name: fullName(guardianship.childKey),
        group: groupName(person(guardianship.childKey).groupKey),
        personId: idOf(guardianship.childKey),
      })),
    pastMatch: { ...match(calendar.pastMatch), score: `${String(pastScore.home)}:${String(pastScore.away)}` },
    unsettledSession: session(unsettled),
    upcomingMatches: calendar.upcomingMatches.map((entry) => ({
      ...match(entry),
      confirmByHoursBefore: Number(entry.confirmByMinutesBefore) / 60,
    })),
    liftsMatch: liftsMatch ? { ...match(liftsMatch), venue: venueText(liftsMatch.venue as PilotPlanVenue) } : null,
    lifts: {
      enabled: plan.lifts !== null,
      offerId: plan.lifts?.offer ? idOf(plan.lifts.offer.key) : null,
      requestId: plan.lifts?.request ? idOf(plan.lifts.request.key) : null,
    },
    cancelledSession: { ...session(calendar.cancelled), reason: calendar.cancelled.reason },
    nextSessions: calendar.nextSessions.map((entry) => ({
      ...session(entry),
      absent: entry.absences.map((absence) => fullName(absence.childKey)),
    })),
    oneOffSession: calendar.oneOff ? session(calendar.oneOff, calendar.oneOff.sessionKey) : null,
    outlineTopics: { series: calendar.seriesOutline.topic, session: calendar.sessionOutline?.topic ?? null },
    fees: {
      previousPeriod: money.previousPeriod,
      currentPeriod: money.currentPeriod,
      groups: money.fees.map((fee) => ({
        group: groupName(fee.groupKey),
        monthlyFee: fee.amount / 100,
        feeId: idOf(fee.key),
      })),
      previousPaid: previous.filter((charge) => charge.payment).length,
      previousUnpaid: previous.filter((charge) => !charge.payment).length,
      currentOpen: money.charges.length - previous.length,
    },
    unpaidChildren: previous
      .filter((charge) => !charge.payment)
      .map((charge) => ({
        name: fullName(charge.childKey),
        group: groupName(person(charge.childKey).groupKey),
        chargeId: idOf(charge.key),
      })),
    threads: plan.messages.threads.map((entry) => ({
      group: groupName(entry.groupKey),
      ...thread(entry),
      followUps: entry.messages.length - 1,
    })),
    announcement: thread(plan.messages.announcement),
  }
}
