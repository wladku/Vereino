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

/** A one-off match of a group (`match:past:<group>`, `match:next:<group>`) and its one session (`<key>:session`). */
export type PilotPlanMatch = PilotPlanSlot & {
  sessionKey: string
  name: string
  /** The final score of a past match (the club's team first); null for an upcoming one. */
  score: { home: number; away: number } | null
  /** The declaration deadline in minutes before the start; null for a past match. */
  confirmByMinutesBefore: number | null
  attendance: PilotPlanAttendance[]
}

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
}

/** DI token of a module's pilot seed contributor, e.g. `club_core.pilotSeed.people`. */
export function pilotSeedContributorToken(module: string): string {
  return `club_core.pilotSeed.${module}`
}

/**
 * Checks the step names of `module`'s contributor: each belongs to the module, is a known step and is listed once.
 * Throws so a typo fails when the module loads instead of skipping a step at seed time.
 */
export function checkPilotSeedSteps(module: string, names: readonly string[]): void {
  for (const name of names) {
    if (!(PILOT_SEED_STEPS as readonly string[]).includes(name) || !name.startsWith(`${module}.`)) {
      throw new Error(`[internal] pilot seed contributor, unknown step: ${[module, name].join(' / ')}`)
    }
  }
  if (new Set(names).size !== names.length) {
    throw new Error(`[internal] pilot seed contributor lists a step twice: ${module}`)
  }
}
