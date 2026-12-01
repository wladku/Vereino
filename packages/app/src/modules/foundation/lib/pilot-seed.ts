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
