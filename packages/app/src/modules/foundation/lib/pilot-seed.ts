// Pilot seed contributors (pilot club seed spec PL-D04, *Proposed Solution* 5; #968). `club_core seed-pilot` builds one
// plan of a fictional club and hands it to every module that owns seeded records: each registers a contributor under the
// optional DI token `club_core.pilotSeed.<module>`, which `club_core` reads with `hasRegistration`, so `club_core` never
// imports another business module and each module writes only its own tables. The plan and the ledger (the record of
// every seeded row by natural key, `club_core_pilot_seed_items`) are typed here so contributors import them from
// `@/modules/foundation` like any foundation helper. Pure: no database, no container (the types that name the
// EntityManager and the container, and the registration, are in `services/pilot-seed.ts`).

export type PilotSeedScope = { tenantId: string; organizationId: string }

/** The steps of a seed run, in the order they run (`<module>.<step>`); a step a module does not register is skipped. */
export const PILOT_SEED_STEPS = [
  'club_core.club',
  'groups.structure',
  'people.persons',
  'groups.memberships',
  'people.accounts',
  // Two steps each: a job command (the session generator, the outline copy) runs in its own transaction and sees only
  // what an earlier step committed.
  'activities.calendar',
  'activities.sessions',
  // The lifts demo (#1686): an offer and a request on the near away match, after the match exists.
  'lifts.demo',
  'training.outlines',
  'training.outline_copies',
  'payments.fees',
  'communication.messages',
] as const
export type PilotSeedStepName = (typeof PILOT_SEED_STEPS)[number]

/** The modules that contribute steps, in first-step order. */
export function pilotSeedModules(): string[] {
  return [...new Set(PILOT_SEED_STEPS.map((step) => step.slice(0, step.indexOf('.'))))]
}

export type PilotWeekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'

/** A group of the plan (`group:<index>`, index from 1 in profile order). */
export type PilotPlanGroup = {
  key: string
  index: number
  name: string
  kind: 'team'
  /** Value or label of an entry of the club's age category dictionary. */
  ageCategory: string
  birthYears: number[]
  /** The ages of the birth years in the anchor's year (the group's `ageFrom`, `ageTo`). */
  ageFrom: number
  ageTo: number
  weekdays: PilotWeekday[]
  start: string
  end: string
  monthlyFee: number
}

export type PilotPersonRole = 'child' | 'guardian' | 'test_parent' | 'test_coach' | 'coach'

/** A fictional person of the plan. Guardians and the second coach have no e-mail and no phone. */
export type PilotPlanPerson = {
  key: string
  role: PilotPersonRole
  firstName: string
  lastName: string
  gender: 'female' | 'male'
  /** `YYYY-MM-DD`. */
  birthDate: string
  /** Only the two test persons carry an e-mail (the profile's test addresses). */
  email: string | null
  /** The group of a child (its key), null for adults. */
  groupKey: string | null
}

export type PilotPlanGuardianship = {
  key: string
  guardianKey: string
  childKey: string
  mainPayer: boolean
}

export type PilotPlanMembership = {
  key: string
  groupKey: string
  personKey: string
  role: 'member' | 'coach'
}

export type PilotPlanAccount = {
  key: string
  personKey: string
  email: string
  /** The club role the account's person holds: the coach role (staff) or a guardian. */
  role: 'coach' | 'guardian'
}

/** A slot of a group's calendar: a club-zone date with wall times (`HH:MM`); the writer turns it into instants. */
export type PilotPlanSlot = {
  key: string
  groupKey: string
  /** `YYYY-MM-DD`. */
  date: string
  start: string
  end: string
}

/** The actual attendance of one child at a past session; `declaredByKey` is the guardian who declared the absence. */
export type PilotPlanAttendance = {
  childKey: string
  actual: 'present' | 'late' | 'absent'
  /** Set only for an absence the guardian declared (`no`, by link) before the start. */
  declaredByKey: string | null
}

/** The weekly training series of a group (`series:<group>`), open-ended, from the first day of the history. */
export type PilotPlanSeries = {
  key: string
  groupKey: string
  name: string
  weekdays: PilotWeekday[]
  startsOn: string
  start: string
  end: string
}

/**
 * A past session of a series (`occurrence:<group>:<date>`): checked off and closed (`done`) with every child's
 * attendance, or — the unsettled one — still planned with nothing marked.
 */
export type PilotPlanPastSession = PilotPlanSlot & { settled: boolean; attendance: PilotPlanAttendance[] }

/** A typed venue outside the club's places (an away match): its name and address. */
export type PilotPlanVenue = { name: string; address: string }

/**
 * A one-off match of a group (`match:past:<group>`, `match:next:<group>`, `match:lifts:<group>`) and its one session
 * (`<key>:session`).
 */
export type PilotPlanMatch = PilotPlanSlot & {
  sessionKey: string
  name: string
  /** The away venue of an away match (at the club's main place when null). */
  venue: PilotPlanVenue | null
  /** The final score of a past match (the club's team first); null for an upcoming one. */
  score: { home: number; away: number } | null
  /** The declaration deadline in minutes before the start; null for a past match. */
  confirmByMinutesBefore: number | null
  attendance: PilotPlanAttendance[]
}

/** A guardian's final "yes" on a near away match (`lifts:yes:<group>:<n>`, #1686): the child comes, so needs a ride. */
export type PilotPlanDeclaration = { key: string; sessionKey: string; childKey: string; guardianKey: string }

/** An absence a guardian declared on a group's next session (`absence:<group>:<n>`). */
export type PilotPlanAbsence = { key: string; childKey: string; guardianKey: string }

export type PilotPlanOutlineExercise = {
  part: 'warm_up' | 'main' | 'cool_down'
  name: string
  minutes: number
  organisation: string
  coachingPoints: string
}

/** A training outline: the series outline of group 1 or the session outline of group 2's next session. */
export type PilotPlanOutline = {
  key: string
  groupKey: string
  topic: string
  goal: string
  specificGoals: string
  ageCategory: string
  durationMinutes: number
  equipment: string
  exercises: PilotPlanOutlineExercise[]
}

/** The training calendar of a pilot club (phase 2): history before the anchor day, the series and what comes next. */
export type PilotPlanCalendar = {
  series: PilotPlanSeries[]
  /** The 28 days before the anchor day, oldest first. */
  pastSessions: PilotPlanPastSession[]
  /** The key of group 1's unsettled past session: its latest one two days or more before the anchor day. */
  unsettledKey: string
  pastMatch: PilotPlanMatch
  /** Each group's first series session after the anchor day (`session:next:<group>`) with its declared absences. */
  nextSessions: (PilotPlanSlot & { absences: PilotPlanAbsence[] })[]
  /** Group 1's first series session in the second week (`cancellation:1`), cancelled with `reason`. */
  cancelled: PilotPlanSlot & { reason: string }
  upcomingMatches: PilotPlanMatch[]
  /**
   * The near away match of each group of the test parent's children (`match:lifts:<group>`, #1686): two to four days
   * after the anchor day, at a fictional away venue, so a family can be shown parent lifts.
   */
  liftsMatches: PilotPlanMatch[]
  /**
   * The guardians' final "yes" on each near away match for every child of its group but the test parent's (whose answer
   * is the presenter's): the children who come, and so are listed without a lift until one is agreed.
   */
  liftsDeclarations: PilotPlanDeclaration[]
  /** A one-off training tomorrow (`oneoff:tomorrow`) when no group trains on the anchor day or the day after. */
  oneOff: (PilotPlanSlot & { sessionKey: string; name: string }) | null
  /** The series outline of group 1 (`outline:series:1`), copied into its upcoming sessions (`outline:copies:1`). */
  seriesOutline: PilotPlanOutline
  /** The session outline of group 2's next session (`outline:session:2`); null with one group. */
  sessionOutline: PilotPlanOutline | null
}

/** A group's monthly fee (`fee:<group>`), valid from the first day of the month before the anchor's. */
export type PilotPlanFee = {
  key: string
  groupKey: string
  name: string
  /** Grosz. */
  amount: number
  /** The payment day of each month (1–28). */
  dueDay: number
  validFrom: string
}

/** A seeded payment of a charge (`payment:<group>:<n>:<YYYY-MM>`): the whole amount due, by transfer or in cash. */
export type PilotPlanPayment = {
  key: string
  method: 'transfer' | 'cash'
  /** `YYYY-MM-DD`, in the first ten days of the charge's month. */
  paidOn: string
  /** The transfer title; null for cash (a cash payment carries its receipt number instead). */
  reference: string | null
}

/** A child's charge of a fee in one month (`charge:<group>:<n>:<YYYY-MM>`), made by that month's generation. */
export type PilotPlanCharge = {
  key: string
  feeKey: string
  childKey: string
  period: string
  /** Null for an open charge: every charge of the current month and the three unpaid of the previous one. */
  payment: PilotPlanPayment | null
}

/** The fees and charges of a pilot club (phase 3): the previous month paid except three, the current month open. */
export type PilotPlanMoney = {
  /** `YYYY-MM` of the month before the anchor's. */
  previousPeriod: string
  /** `YYYY-MM` of the anchor's month. */
  currentPeriod: string
  fees: PilotPlanFee[]
  /** One charge generation per month (`generation:<YYYY-MM>`), previous month first; none without a fee. */
  generations: { key: string; period: string }[]
  charges: PilotPlanCharge[]
  /** The children whose previous month's charge stays unpaid; never a child of the test parent. */
  unpaidChildKeys: string[]
}

/** A message of a thread, by the test coach, at a club-zone date and wall time. */
export type PilotPlanMessage = { body: string; date: string; time: string }

/** A thread written by the test coach: a group thread (`thread:<group>:<n>`) or the club announcement. */
export type PilotPlanThread = {
  key: string
  /** The group a group thread addresses; null for the club-wide announcement. */
  groupKey: string | null
  subject: string
  /** The opening message first, then the follow-ups, oldest first. */
  messages: PilotPlanMessage[]
}

/** The threads of a pilot club (phase 3): two per group with follow-ups and one club-wide announcement. */
export type PilotPlanMessages = { threads: PilotPlanThread[]; announcement: PilotPlanThread }

/** A person's acknowledgement of the lifts notice or their `join_lifts` consent, keyed per person. */
export type PilotPlanPersonItem = { key: string; personKey: string }

/** A seeded lift offer of a fictional family (`lifts:offer:<group>`) on a lifts match's session. */
export type PilotPlanLiftOffer = {
  key: string
  /** The session key of the lifts match (`match:lifts:<group>:session`). */
  sessionKey: string
  groupKey: string
  driverKey: string
  seats: number
  pickupPlace: string
  /** `HH:MM` on the match day, before the start (direction `to`). */
  pickupTime: string
  note: string | null
}

/** A seeded open request of a fictional family (`lifts:request:<group>`) for their child, to the whole circle. */
export type PilotPlanLiftRequest = {
  key: string
  sessionKey: string
  groupKey: string
  requesterKey: string
  passengerKeys: string[]
  pickupPlace: string
  message: string | null
}

/**
 * The lifts demo of a pilot club (profile flag `lifts`, #1686): the club switch on (`lifts:switch`), the `join_lifts`
 * consent of the fictional families who drive or ask (never the test parent: the consent has no source to mark it as
 * seeded, so the presenter gives it in the profile), their notice acknowledgements, one open offer and one open
 * request on group 1's lifts match. `offer` and `request` are null when group 1 has fewer than three children.
 */
export type PilotPlanLifts = {
  switchKey: string
  consents: PilotPlanPersonItem[]
  noticeAcks: PilotPlanPersonItem[]
  offer: PilotPlanLiftOffer | null
  request: PilotPlanLiftRequest | null
}

/** The whole fictional club, built from the slug, the profile and the anchor date; it carries no ids. */
export type PilotPlan = {
  slug: string
  /** The club-timezone date of the first run (`YYYY-MM-DD`); every date of the plan is relative to it. */
  anchorDate: string
  club: {
    /** `club:settings`: the club's existing settings row, updated once. */
    key: string
    shortName: string
    description: string
    accentColor: string
    contactEmail: string
    contactPhone: string
  }
  mainPlace: { key: string; name: string; address: string }
  section: { key: string; name: string; publicDescription: string; publicConditions: string }
  /** The season holding the anchor (1 September – 31 August), `season:current`. */
  season: { key: string; name: string; startsOn: string; endsOn: string }
  /** First day of the seeded memberships, guardianships and roles: early enough to cover the history. */
  validFrom: string
  groups: PilotPlanGroup[]
  opponent: { key: string; name: string }
  persons: PilotPlanPerson[]
  guardianships: PilotPlanGuardianship[]
  /** Consents every guardianship records as granted (regulations, trips); image is not given, medical never seeded. */
  grantedConsents: string[]
  /** Persons who hold the club's coach role (`role:coach:<person key>`). */
  coachRoles: { key: string; personKey: string }[]
  memberships: PilotPlanMembership[]
  accounts: PilotPlanAccount[]
  calendar: PilotPlanCalendar
  money: PilotPlanMoney
  messages: PilotPlanMessages
  /** The lifts demo; null when the profile's `lifts` flag is false. */
  lifts: PilotPlanLifts | null
}

/** DI token of a module's pilot seed contributor, e.g. `club_core.pilotSeed.people`. */
export function pilotSeedContributorToken(module: string): string {
  return `club_core.pilotSeed.${module}`
}

/**
 * Checks the step names of `module`'s contributor: each belongs to the module, is a known step of `known` (the seed's
 * steps unless given) and is listed once. Throws so a typo fails when the module loads instead of skipping a step.
 */
export function checkPilotSeedSteps(
  module: string,
  names: readonly string[],
  known: readonly string[] = PILOT_SEED_STEPS,
): void {
  for (const name of names) {
    if (!known.includes(name) || !name.startsWith(`${module}.`)) {
      throw new Error(`[internal] pilot seed contributor, unknown step: ${[module, name].join(' / ')}`)
    }
  }
  if (new Set(names).size !== names.length) {
    throw new Error(`[internal] pilot seed contributor lists a step twice: ${module}`)
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Pilot club refresh (pilot club refresh spec PF-D02, *Proposed Solution* 3–5; #1608). `seed-pilot --refresh` rolls a
// pilot club's living history forward to today. It does not rebuild the seed's plan: each module first reads what the
// club holds (its own tables only) into one facts object, `club_core` builds a refresh plan from the facts (pure), and
// each module writes its part of the plan, each write only when it is missing. Ids of other modules' records flow only
// through the facts and the plan.

/** The refresh steps, in the order they run; the facts of every module are read before the first write step. */
export const PILOT_REFRESH_STEPS = [
  'groups.refresh_structure',
  'activities.refresh_history',
  'activities.refresh_upcoming',
  // The lifts demo on the new near away match (#1686).
  'lifts.refresh_demo',
  'training.refresh_outlines',
  'training.refresh_outline_copies',
  'payments.refresh_fees',
  'communication.refresh_messages',
] as const
export type PilotRefreshStepName = (typeof PILOT_REFRESH_STEPS)[number]

/** The modules whose facts a refresh reads, in this order (a later module may use an earlier one's facts). */
export const PILOT_REFRESH_FACT_MODULES = [
  'groups',
  'people',
  'activities',
  'training',
  'payments',
  'communication',
] as const

/** A membership of a found group's roster: who, with which role, from when to when (club-zone dates). */
export type PilotRefreshMember = { personId: string; validFrom: string; validTo: string | null }

/** An active group of the club, as `groups` reads it. */
export type PilotRefreshGroup = {
  id: string
  name: string
  kind: string
  /** ISO instant; groups are ordered by it, oldest first. */
  createdAt: string
  participants: PilotRefreshMember[]
  coachIds: string[]
}

/** A weekly training series of a group, as `activities` reads it. */
export type PilotRefreshSeries = {
  id: string
  groupId: string
  sectionId: string
  placeId: string | null
  coachPersonId: string | null
  /** `MO`…`SU`. */
  weekdays: string[]
  /** `HH:MM`. */
  start: string
  end: string
}

/** A session of a found group, as `activities` reads it (and `training` marks with its outline). */
export type PilotRefreshSession = {
  id: string
  activityId: string
  groupId: string
  /** The activity's type (`training`, `match`, …) and whether it is a series (a recurrence rule). */
  type: string
  series: boolean
  /** `YYYY-MM-DD` in the club zone. */
  date: string
  /** ISO instants and the wall times (`HH:MM`) in the club zone. */
  startAt: string
  endAt: string
  start: string
  end: string
  status: string
  coachPersonId: string | null
  /** A live attendance row the ledger does not list: a person checked off or declared (never touched by a refresh). */
  touched: boolean
  /** The persons with a live attendance row and how many of the rows declare `no`. */
  attendancePersonIds: string[]
  declaredNo: number
  /** Set by `training`: the session has a live outline. */
  hasOutline: boolean
  /** An away activity (`is_away`): the near lifts matches (#1686), never the regular upcoming match. */
  away: boolean
}

/** What the club holds, read by each module from its own tables before the plan is built. */
export type PilotRefreshFacts = {
  /** The run's anchor: today in the club's time zone. */
  anchorDate: string
  /** The run's instant (ISO). */
  now: string
  timeZone: string
  /** `groups`: active groups, oldest first. */
  groups: PilotRefreshGroup[]
  /** `groups`: the club's oldest live opponent and its name. */
  opponentId: string | null
  opponentName: string | null
  /** `people`: the groups' coaches whose last name ends with "(test)". */
  testCoachIds: string[]
  /** `people`: the guardian who declares for each participant (the main payer first). */
  guardianOf: Record<string, string>
  /** `people`: the wards of a guardian with a platform account (the test parent). */
  testParentWardIds: string[]
  /** `people`: every guardian of each participant valid on the anchor day (the participants of a new thread). */
  guardiansOf: Record<string, string[]>
  /** `activities`: the weekly training series of the active groups. */
  series: PilotRefreshSeries[]
  /** `activities`: the sessions of the active groups from the oldest planned one to 28 days after the anchor. */
  sessions: PilotRefreshSession[]
  /** `activities`: the sessions the fill wrote for missing series dates of the last 28 days (planned in a dry run). */
  filled: number
  /** `training`: the series with a live outline. */
  outlinedSeriesIds: string[]
  /** `payments`: the club has a live fee valid in the anchor's month (no fee, no generation). */
  hasFees: boolean
  /** `payments`: the months (`YYYY-MM`) of the previous and the anchor's month that have a month's generation (an undone one counts, as for the daily job). */
  generatedPeriods: string[]
  /** `payments`: the previous month's live generation and its live charges (whether any payment is on each); null when there is none. */
  previousMonth: PilotRefreshMonth | null
  /** `communication`: the club-zone date (`YYYY-MM-DD`) of each found group's newest thread. */
  lastThreadDateOf: Record<string, string>
  /** `club_core`: the club has parent lifts on (#1686). */
  liftsEnabled: boolean
  /** `people`: the guardians among `guardiansOf` who joined lifts (`join_lifts_at` set; #1686). */
  liftsJoinedIds: string[]
}

/** A month's live charge generation as the refresh reads it: its charges, each with its debtor and whether it carries a payment. */
export type PilotRefreshMonth = {
  period: string
  generationId: string
  charges: { id: string; personId: string | null; paid: boolean }[]
}

/** The empty facts of a run; each module fills its part. */
export function emptyPilotRefreshFacts(anchorDate: string, now: string, timeZone: string): PilotRefreshFacts {
  return {
    anchorDate,
    now,
    timeZone,
    groups: [],
    opponentId: null,
    opponentName: null,
    testCoachIds: [],
    guardianOf: {},
    testParentWardIds: [],
    series: [],
    sessions: [],
    filled: 0,
    outlinedSeriesIds: [],
    guardiansOf: {},
    hasFees: false,
    generatedPeriods: [],
    previousMonth: null,
    lastThreadDateOf: {},
    liftsEnabled: false,
    liftsJoinedIds: [],
  }
}

/** The attendance a refresh writes for one person when it closes a session. */
export type PilotRefreshAttendance = {
  personId: string
  actual: 'present' | 'late' | 'absent'
  /** The guardian who declared the absence by link the evening before; null otherwise. */
  declaredById: string | null
}

/** A session the refresh closes (`done`) with attendance marked by `markedById` as a coach. */
export type PilotRefreshClose = {
  key: string
  occurrenceId: string
  markedById: string
  attendance: PilotRefreshAttendance[]
  /** The final score written on a closed match (the club's team first); null for a training. */
  score: { home: number; away: number } | null
}

/** A one-off activity the refresh adds (a match or a training) with its one session. */
export type PilotRefreshOneOff = {
  key: string
  groupId: string
  sectionId: string
  placeId: string | null
  coachPersonId: string
  name: string
  type: 'match' | 'training'
  date: string
  start: string
  end: string
  /** Deadline in minutes before the start (an upcoming match); null otherwise. */
  confirmByMinutesBefore: number | null
  /** The away venue of a near lifts match (#1686): no club place then (`placeId` null) and `is_away`; null otherwise. */
  venue: PilotPlanVenue | null
  /** A past match: closed with this score and attendance; null for an upcoming one. */
  past: { score: { home: number; away: number }; attendance: PilotRefreshAttendance[]; markedById: string } | null
}

/** A payment the refresh records on a charge of a fully open previous month: the whole amount due. */
export type PilotRefreshPayment = {
  key: string
  chargeId: string
  method: 'transfer' | 'cash'
  /** `YYYY-MM-DD`, in the first ten days of the charge's month. */
  paidOn: string
  /** The transfer title; null for cash. */
  reference: string | null
}

/** Step 7 (fees): the anchor's month generated when it is not, and a fully open previous month paid except three children. */
export type PilotRefreshFees = {
  /** The anchor's month to generate (`refresh:<anchor>:generation:<YYYY-MM>`); null when it is generated or the club has no fee. */
  generation: { key: string; period: string } | null
  /** The previous month's payments; empty unless that month is fully open. */
  payments: PilotRefreshPayment[]
  /** The persons whose previous month's charges stay unpaid; never a ward of the test parent. */
  unpaidPersonIds: string[]
}

/** Why a person takes part in a refreshed thread (the communication module's participant reasons). */
export type PilotRefreshThreadReason = 'author' | 'participant' | 'guardian' | 'coach'

/** Step 8 (messages): one thread of a found group by the test coach, dated the anchor day. */
export type PilotRefreshThread = {
  key: string
  groupId: string
  sectionId: string
  authorPersonId: string
  subject: string
  body: string
  /** ISO instant of the thread and its one message. */
  at: string
  participants: { personId: string; reasons: PilotRefreshThreadReason[] }[]
}

/**
 * The lifts demo of a refresh (#1686): an open offer and an open request by two families who joined lifts, on the near
 * lifts match the same refresh adds (`matchKey`; its session id is the ledger's `<matchKey>:session`).
 */
export type PilotRefreshLiftsDemo = {
  matchKey: string
  groupId: string
  sectionId: string
  /** The match session's end instant (ISO), the rows' purge snapshot. */
  sessionEndAt: string
  offer: { key: string; driverId: string; seats: number; pickupPlace: string; pickupTime: string; note: string | null }
  request: { key: string; requesterId: string; passengerIds: string[]; pickupPlace: string; message: string | null }
  /** The notice acknowledgements of the driver and the requester (adopted when they exist). */
  noticeAcks: { key: string; personId: string }[]
}

/** The refresh plan of one club on one anchor day: every write with its natural key `refresh:<anchor>:…`. */
export type PilotRefreshPlan = {
  anchorDate: string
  /** The club's time zone (wall times of the plan are in it). */
  timeZone: string
  /** The found groups in order (groups 1 and 2 are the first two). */
  groups: { id: string; name: string; kind: string }[]
  testCoachId: string
  /** The club's opponent; null when `groups.refresh_structure` adds one named `opponentName` (ledger `refresh:opponent`). */
  opponentId: string | null
  opponentName: string
  close: PilotRefreshClose[]
  /** The one session left open on purpose (group 1's latest two or more days back); null when there is none. */
  heldSessionId: string | null
  /**
   * Guardian declarations `no` on each group's next session: an existing one (`occurrenceId`) or a one-off training or
   * match the same refresh adds (`sessionKey`; its session id is the ledger's `<sessionKey>:session`, #1724). Exactly
   * one of the two is set.
   */
  absences: {
    key: string
    occurrenceId: string | null
    sessionKey: string | null
    personId: string
    guardianId: string
  }[]
  cancellation: { key: string; occurrenceId: string; reason: string } | null
  /** Upcoming matches and group 1's past match. */
  matches: PilotRefreshOneOff[]
  /** The near away matches of the test parent's children's groups without one in the next days (#1686). */
  liftsMatches: PilotRefreshOneOff[]
  /** Guardians' final "yes" on each new lifts match (`<matchKey>:session`), never for a ward of the test parent. */
  liftsDeclarations: { key: string; matchKey: string; personId: string; guardianId: string }[]
  /** The offer and the request on the first new lifts match; null while lifts are off or too few families joined. */
  liftsDemo: PilotRefreshLiftsDemo | null
  /** A one-off training tomorrow when neither group 1 nor group 2 has a session today or tomorrow. */
  oneOff: PilotRefreshOneOff | null
  /** A session outline on group 2's next session. */
  sessionOutline: {
    key: string
    occurrenceId: string
    groupId: string
    sectionId: string
    outline: PilotPlanOutline
  } | null
  /** Group 1's series outline copied into its upcoming sessions without one (`training.outlines.sync_sessions`). */
  outlineCopies: { key: string; seriesId: string } | null
  /** Step 7: this month's charges and the previous month's payments. */
  fees: PilotRefreshFees
  /** Step 8: a new thread per found group without one from the last 7 days. */
  threads: PilotRefreshThread[]
  /** What the plan could not place (a group without participants, no free day …), one code each. */
  warnings: string[]
}

/** The ledger key of the opponent a refresh adds when the club has none (created once, not per day). */
export const PILOT_REFRESH_OPPONENT_KEY = 'refresh:opponent'
