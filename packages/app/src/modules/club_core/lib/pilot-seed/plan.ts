// The plan of a pilot club (pilot club seed spec *Proposed Solution* 3–4, PL-REQ-04, PL-REQ-05; #968): every record the
// seed writes, built from the slug, the profile and the anchor date (the first run's date), with a natural key each and
// no ids. The same inputs always give the same plan, so a re-run (on any day: the anchor is stored) finds every key in
// the ledger and writes nothing. People are fictional: names from fixed lists, guardians and the second coach without
// e-mail or phone; only the two test persons carry the profile's test e-mails. Pure.
import { addDays, type CalendarDate } from '@vereino/core'
import type {
  PilotPlan,
  PilotPlanCalendar,
  PilotPlanGuardianship,
  PilotPlanLifts,
  PilotPlanMembership,
  PilotPlanPerson,
} from '@/modules/foundation'
import { buildPilotCalendar, minutesOf, pilotCalendarCounts, pilotCalendarKeys, wallTime } from './calendar'
import { buildPilotMessages, pilotMessagesCounts, pilotMessagesKeys } from './messages'
import { buildPilotMoney, pilotMoneyCounts, pilotMoneyKeys } from './money'
import { childNames, guardianName, pick, pickIndex, seededRng, ADULT_MALE_NAMES, SURNAMES, type Rng } from './names'
import { pilotContact, type PilotProfile } from './profile'

/** How long before the anchor the seeded people's memberships, guardianships and roles start at the latest. */
export const PILOT_HISTORY_LEAD_DAYS = 35
/** The consents every guardianship records as granted; image is not given, medical is the guardian's own (no seed). */
export const PILOT_GRANTED_CONSENTS: readonly string[] = ['regulations', 'trips']
export const TEST_PARENT_NAME = { firstName: 'Rodzic', lastName: 'Testowy' } as const
export const TEST_COACH_LAST_NAME = 'Trener (test)'

/** The lifts demo's texts (Polish data, not UI) and the offer's seats; the driver picks the children up 45 minutes early. */
export const PILOT_LIFT_SEATS = 3
export const PILOT_LIFT_PICKUP_LEAD_MINUTES = 45
export const PILOT_LIFT_OFFER_PLACE = 'Parking przy hali klubowej'
export const PILOT_LIFT_OFFER_NOTE = 'Mam trzy wolne miejsca, wyjeżdżamy punktualnie.'
export const PILOT_LIFT_REQUEST_PLACE = 'Przystanek przy kościele'
export const PILOT_LIFT_REQUEST_MESSAGE = 'Czy ktoś może zabrać nasze dziecko na mecz? Pracujemy do późna.'

/**
 * The lifts demo (#1686): on group 1's near away match, the guardian of group 1's second child offers seats and the
 * guardian of its third child asks for one for that child; both joined lifts and acknowledged the notice. The test
 * parent's consent is not seeded (no source marks a seeded consent; the presenter gives it in the profile). With fewer
 * than three children in group 1 there is no offer and no request, only the switch.
 */
export function buildPilotLifts(calendar: PilotPlanCalendar, persons: readonly PilotPlanPerson[]): PilotPlanLifts {
  const match = calendar.liftsMatches.find((entry) => entry.groupKey === 'group:1')
  const has = (key: string) => persons.some((person) => person.key === key)
  const driverKey = 'guardian:1:2'
  const requesterKey = 'guardian:1:3'
  const lifts: PilotPlanLifts = { switchKey: 'lifts:switch', consents: [], noticeAcks: [], offer: null, request: null }
  if (!match || !has(driverKey) || !has(requesterKey)) return lifts
  const families = [driverKey, requesterKey]
  lifts.consents = families.map((personKey) => ({ key: `lifts:consent:${personKey}`, personKey }))
  lifts.noticeAcks = families.map((personKey) => ({ key: `lifts:notice:${personKey}`, personKey }))
  lifts.offer = {
    key: 'lifts:offer:1',
    sessionKey: match.sessionKey,
    groupKey: match.groupKey,
    driverKey,
    seats: PILOT_LIFT_SEATS,
    pickupPlace: PILOT_LIFT_OFFER_PLACE,
    pickupTime: wallTime(minutesOf(match.start) - PILOT_LIFT_PICKUP_LEAD_MINUTES),
    note: PILOT_LIFT_OFFER_NOTE,
  }
  lifts.request = {
    key: 'lifts:request:1',
    sessionKey: match.sessionKey,
    groupKey: match.groupKey,
    requesterKey,
    passengerKeys: ['child:1:3'],
    pickupPlace: PILOT_LIFT_REQUEST_PLACE,
    message: PILOT_LIFT_REQUEST_MESSAGE,
  }
  return lifts
}

/** Every natural key of a lifts demo. */
export function pilotLiftsKeys(lifts: PilotPlanLifts | null): string[] {
  if (!lifts) return []
  return [
    lifts.switchKey,
    ...lifts.consents.map((entry) => entry.key),
    ...lifts.noticeAcks.map((entry) => entry.key),
    ...(lifts.offer ? [lifts.offer.key] : []),
    ...(lifts.request ? [lifts.request.key] : []),
  ]
}

/** The season (1 September – 31 August) holding `date`, named `YYYY/YYYY`. */
export function pilotSeason(date: CalendarDate): { name: string; startsOn: CalendarDate; endsOn: CalendarDate } {
  const year = Number(date.slice(0, 4))
  const first = Number(date.slice(5, 7)) >= 9 ? year : year - 1
  return {
    name: `${String(first)}/${String(first + 1)}`,
    startsOn: `${String(first)}-09-01`,
    endsOn: `${String(first + 1)}-08-31`,
  }
}

/** The first day of the seeded people's memberships and roles: the season start, or earlier to cover the history. */
export function pilotValidFrom(anchor: CalendarDate): CalendarDate {
  const seasonStart = pilotSeason(anchor).startsOn
  const lead = addDays(anchor, -PILOT_HISTORY_LEAD_DAYS)
  return lead < seasonStart ? lead : seasonStart
}

/** The ages (`ageFrom`, `ageTo`) of a group's birth years in the anchor's year, bounded to 0–99. */
export function pilotAgeRange(birthYears: readonly number[], anchor: CalendarDate): { ageFrom: number; ageTo: number } {
  const year = Number(anchor.slice(0, 4))
  const bound = (age: number) => Math.min(99, Math.max(0, age))
  return { ageFrom: bound(year - Math.max(...birthYears)), ageTo: bound(year - Math.min(...birthYears)) }
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/** A day of `year` from `rng` (months 1–12, days 1–28, so every date exists). */
function dateIn(rng: Rng, year: number): CalendarDate {
  return `${String(year)}-${pad(pickIndex(rng, 12) + 1)}-${pad(pickIndex(rng, 28) + 1)}`
}

/** An adult's birth date between `from` and `to` (inclusive years). */
function adultBirthDate(rng: Rng, from: number, to: number): CalendarDate {
  return dateIn(rng, from + pickIndex(rng, to - from + 1))
}

/** Builds the plan; its keys are unique by construction (indexes in profile order), which the unit tests check. */
export function buildPilotPlan(slug: string, profile: PilotProfile, anchorDate: CalendarDate): PilotPlan {
  const rng = seededRng(`pilot:${slug}`)
  const contact = pilotContact(slug, profile)
  const groups = profile.groups.map((group, offset) => ({
    key: `group:${String(offset + 1)}`,
    index: offset + 1,
    name: group.name,
    kind: group.kind,
    ageCategory: group.ageCategory,
    birthYears: [...group.birthYears],
    ...pilotAgeRange(group.birthYears, anchorDate),
    weekdays: [...group.weekdays],
    start: group.start,
    end: group.end,
    monthlyFee: group.monthlyFee,
  }))
  const persons: PilotPlanPerson[] = []
  const guardianships: PilotPlanGuardianship[] = []
  const memberships: PilotPlanMembership[] = []
  const testParent: PilotPlanPerson = {
    key: 'person:test_parent',
    role: 'test_parent',
    ...TEST_PARENT_NAME,
    gender: 'male',
    birthDate: adultBirthDate(rng, 1985, 1990),
    email: profile.accounts.parentEmail,
    groupKey: null,
  }
  const testCoach: PilotPlanPerson = {
    key: 'person:test_coach',
    role: 'test_coach',
    firstName: profile.accounts.coachFirstName,
    lastName: TEST_COACH_LAST_NAME,
    gender: 'male',
    birthDate: adultBirthDate(rng, 1985, 1990),
    email: profile.accounts.coachEmail,
    groupKey: null,
  }
  const secondCoach: PilotPlanPerson = {
    key: 'person:coach_2',
    role: 'coach',
    firstName: pick(rng, ADULT_MALE_NAMES),
    lastName: pick(rng, SURNAMES),
    gender: 'male',
    birthDate: adultBirthDate(rng, 1980, 1995),
    email: null,
    groupKey: null,
  }
  persons.push(testParent, testCoach, secondCoach)
  const taken = new Set<string>()
  for (const group of groups) {
    const names = childNames(rng, profile.childrenPerGroup, taken)
    names.forEach((name, offset) => {
      const n = String(offset + 1)
      const child: PilotPlanPerson = {
        key: `child:${String(group.index)}:${n}`,
        role: 'child',
        ...name,
        birthDate: dateIn(rng, group.birthYears[pickIndex(rng, group.birthYears.length)]),
        email: null,
        groupKey: group.key,
      }
      persons.push(child)
      memberships.push({
        key: `membership:${String(group.index)}:${n}`,
        groupKey: group.key,
        personKey: child.key,
        role: 'member',
      })
      // "Rodzic Testowy" is the guardian and main payer of the first child of each of the first two groups.
      if (offset === 0 && group.index <= 2) {
        guardianships.push({
          key: `guardianship:test_parent:${String(group.index)}`,
          guardianKey: testParent.key,
          childKey: child.key,
          mainPayer: true,
        })
        return
      }
      const guardian: PilotPlanPerson = {
        key: `guardian:${String(group.index)}:${n}`,
        role: 'guardian',
        ...guardianName(rng, name),
        birthDate: adultBirthDate(rng, 1978, 1992),
        email: null,
        groupKey: null,
      }
      persons.push(guardian)
      guardianships.push({
        key: `guardianship:${String(group.index)}:${n}`,
        guardianKey: guardian.key,
        childKey: child.key,
        mainPayer: true,
      })
    })
    memberships.push({
      key: `membership:coach:${String(group.index)}`,
      groupKey: group.key,
      personKey: testCoach.key,
      role: 'coach',
    })
  }
  memberships.push({
    key: 'membership:coach_2:1',
    groupKey: 'group:1',
    personKey: secondCoach.key,
    role: 'coach',
  })
  const calendar = buildPilotCalendar({
    slug,
    anchorDate,
    groups,
    persons,
    guardianships,
    opponentName: profile.opponentName,
    testParentKey: testParent.key,
  })
  const plan: PilotPlan = {
    slug,
    anchorDate,
    club: {
      key: 'club:settings',
      shortName: profile.club.shortName,
      description: profile.club.description,
      accentColor: profile.club.accentColor.toLowerCase(),
      contactEmail: contact.email,
      contactPhone: contact.phone,
    },
    mainPlace: { key: 'place:main', ...profile.club.mainPlace },
    section: { key: 'section:main', ...profile.section },
    season: { key: 'season:current', ...pilotSeason(anchorDate) },
    validFrom: pilotValidFrom(anchorDate),
    groups,
    opponent: { key: 'opponent:main', name: profile.opponentName },
    persons,
    guardianships,
    grantedConsents: [...PILOT_GRANTED_CONSENTS],
    coachRoles: [testCoach, secondCoach].map((person) => ({ key: `role:coach:${person.key}`, personKey: person.key })),
    memberships,
    accounts: [
      { key: 'account:test_coach', personKey: testCoach.key, email: profile.accounts.coachEmail, role: 'coach' },
      { key: 'account:test_parent', personKey: testParent.key, email: profile.accounts.parentEmail, role: 'guardian' },
    ],
    calendar,
    money: buildPilotMoney({ slug, anchorDate, groups, persons, guardianships, testParentKey: testParent.key }),
    messages: buildPilotMessages({
      anchorDate,
      clubName: profile.club.shortName,
      groups,
      opponentName: profile.opponentName,
    }),
    lifts: profile.lifts ? buildPilotLifts(calendar, persons) : null,
  }
  return plan
}

/** Every natural key of a plan (the ledger keys a full run writes, besides `anchor` and `lease`). */
export function pilotPlanKeys(plan: PilotPlan): string[] {
  return [
    plan.club.key,
    plan.mainPlace.key,
    plan.section.key,
    plan.season.key,
    ...plan.groups.map((group) => group.key),
    plan.opponent.key,
    ...plan.persons.map((person) => person.key),
    ...plan.guardianships.map((guardianship) => guardianship.key),
    ...plan.coachRoles.map((role) => role.key),
    ...plan.memberships.map((membership) => membership.key),
    ...plan.accounts.map((account) => account.key),
    ...pilotCalendarKeys(plan.calendar),
    ...pilotMoneyKeys(plan.money),
    ...pilotMessagesKeys(plan.messages),
    ...pilotLiftsKeys(plan.lifts),
  ]
}

/** Planned record counts per kind, for the dry run. */
export function pilotPlanCounts(plan: PilotPlan): Record<string, number> {
  const role = (name: PilotPlanPerson['role']) => plan.persons.filter((person) => person.role === name).length
  return {
    places: 1,
    sections: 1,
    seasons: 1,
    groups: plan.groups.length,
    opponents: 1,
    children: role('child'),
    guardians: role('guardian') + role('test_parent'),
    coaches: role('coach') + role('test_coach'),
    guardianships: plan.guardianships.length,
    coachRoles: plan.coachRoles.length,
    memberships: plan.memberships.length,
    accounts: plan.accounts.length,
    ...pilotCalendarCounts(plan.calendar),
    ...pilotMoneyCounts(plan.money),
    ...pilotMessagesCounts(plan.messages),
    liftsSwitch: plan.lifts ? 1 : 0,
    liftsConsents: plan.lifts?.consents.length ?? 0,
    liftsOffers: plan.lifts?.offer ? 1 : 0,
    liftsRequests: plan.lifts?.request ? 1 : 0,
  }
}
