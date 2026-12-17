import { describe, expect, it } from '@jest/globals'
import exampleJson from '../../../../../../../docs/ops/pilot-club.example.json'
import {
  buildPilotPlan,
  pilotAgeRange,
  pilotPlanCounts,
  pilotPlanKeys,
  pilotSeason,
  pilotValidFrom,
} from '../pilot-seed/plan'
import { parsePilotProfile, type PilotProfile } from '../pilot-seed/profile'
import { pilotSummary } from '../pilot-seed/summary'

function profile(change?: (raw: Record<string, unknown>) => void): PilotProfile {
  const raw = structuredClone(exampleJson) as Record<string, unknown>
  change?.(raw)
  const parsed = parsePilotProfile(JSON.stringify(raw))
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.problems))
  return parsed.profile
}

describe('pilot season, validity and ages', () => {
  it('takes the September–August season of the date', () => {
    expect(pilotSeason('2026-12-01')).toEqual({ name: '2026/2027', startsOn: '2026-09-01', endsOn: '2027-08-31' })
    expect(pilotSeason('2027-03-15')).toEqual({ name: '2026/2027', startsOn: '2026-09-01', endsOn: '2027-08-31' })
    expect(pilotSeason('2026-09-01').name).toBe('2026/2027')
  })

  it('starts the seeded memberships early enough for the four weeks of history', () => {
    expect(pilotValidFrom('2026-12-01')).toBe('2026-09-01')
    expect(pilotValidFrom('2026-09-10')).toBe('2026-08-06')
  })

  it('turns birth years into the ages of the anchor year, bounded', () => {
    expect(pilotAgeRange([2018, 2019], '2026-12-01')).toEqual({ ageFrom: 7, ageTo: 8 })
    expect(pilotAgeRange([1990], '2100-01-01')).toEqual({ ageFrom: 99, ageTo: 99 })
    expect(pilotAgeRange([2100], '2026-01-01')).toEqual({ ageFrom: 0, ageTo: 0 })
  })
})

describe('buildPilotPlan (pilot club seed spec PL-REQ-04, PL-REQ-05)', () => {
  const plan = buildPilotPlan('orly-testowo', profile(), '2026-12-01')

  it('is deterministic per slug and different for another slug', () => {
    expect(buildPilotPlan('orly-testowo', profile(), '2026-12-01')).toEqual(plan)
    const other = buildPilotPlan('sokoly', profile(), '2026-12-01')
    expect(other.persons.map((person) => person.lastName)).not.toEqual(plan.persons.map((person) => person.lastName))
  })

  it('plans 9 children per group born in its years, each with one guardian without e-mail', () => {
    for (const group of plan.groups) {
      const children = plan.persons.filter((person) => person.groupKey === group.key)
      expect(children).toHaveLength(9)
      for (const child of children) {
        expect(group.birthYears).toContain(Number(child.birthDate.slice(0, 4)))
        expect(child.email).toBeNull()
        const links = plan.guardianships.filter((link) => link.childKey === child.key)
        expect(links).toHaveLength(1)
        expect(links[0]?.mainPayer).toBe(true)
      }
    }
    const guardians = plan.persons.filter((person) => person.role === 'guardian')
    expect(guardians).toHaveLength(16)
    expect(guardians.every((guardian) => guardian.email === null)).toBe(true)
  })

  it('makes "Rodzic Testowy" guardian of the first child of the first two groups, with the test e-mail', () => {
    const parent = plan.persons.find((person) => person.role === 'test_parent')
    expect(parent).toMatchObject({ firstName: 'Rodzic', lastName: 'Testowy', email: 'rodzic@pilot.example' })
    expect(
      plan.guardianships.filter((link) => link.guardianKey === 'person:test_parent').map((link) => link.childKey),
    ).toEqual(['child:1:1', 'child:2:1'])
    expect(Number(parent?.birthDate.slice(0, 4))).toBeGreaterThanOrEqual(1985)
  })

  it('makes the test coach coach of every group and a second coach without an account', () => {
    const coach = plan.persons.find((person) => person.role === 'test_coach')
    expect(coach).toMatchObject({ firstName: 'Marek', lastName: 'Trener (test)', email: 'trener@pilot.example' })
    const coaching = plan.memberships.filter((membership) => membership.role === 'coach')
    expect(coaching.filter((membership) => membership.personKey === coach?.key)).toHaveLength(2)
    const second = plan.persons.find((person) => person.role === 'coach')
    expect(second?.email).toBeNull()
    expect(coaching.some((membership) => membership.personKey === second?.key)).toBe(true)
    expect(plan.coachRoles.map((role) => role.personKey)).toEqual(['person:test_coach', 'person:coach_2'])
    expect(plan.accounts.map((account) => account.role)).toEqual(['coach', 'guardian'])
  })

  it('grants regulations and trips only, and carries the display data and age ranges', () => {
    expect(plan.grantedConsents).toEqual(['regulations', 'trips'])
    expect(plan.club).toMatchObject({ contactEmail: 'kontakt@orly-testowo.example', accentColor: '#1d4ed8' })
    expect(plan.groups[0]).toMatchObject({ key: 'group:1', ageFrom: 7, ageTo: 8, ageCategory: 'zak' })
    expect(plan.season.name).toBe('2026/2027')
  })

  it('has unique keys and counts every planned kind', () => {
    const keys = pilotPlanKeys(plan)
    expect(new Set(keys).size).toBe(keys.length)
    expect(pilotPlanCounts(plan)).toEqual({
      places: 1,
      sections: 1,
      seasons: 1,
      groups: 2,
      opponents: 1,
      children: 18,
      guardians: 17,
      coaches: 2,
      guardianships: 18,
      coachRoles: 2,
      memberships: 21,
      accounts: 2,
      series: 2,
      pastSessions: 16,
      pastAttendances: 135,
      unsettledSessions: 1,
      matches: 3,
      liftsMatches: 2,
      liftsDeclarations: 16,
      declaredAbsences: 4,
      cancelledSessions: 1,
      oneOffSessions: 0,
      outlines: 2,
      fees: 2,
      chargeGenerations: 2,
      charges: 36,
      payments: 15,
      cashPayments: pilotPlanCounts(plan).cashPayments,
      unpaidCharges: 3,
      threads: 4,
      announcements: 1,
      threadMessages: 11,
      liftsSwitch: 1,
      liftsConsents: 2,
      liftsOffers: 1,
      liftsRequests: 1,
    })
  })

  it('gives a one-group club one test child', () => {
    const single = buildPilotPlan(
      'solo',
      profile((raw) => {
        raw.groups = (raw.groups as unknown[]).slice(0, 1)
        raw.childrenPerGroup = 3
      }),
      '2026-12-01',
    )
    expect(single.guardianships.filter((link) => link.guardianKey === 'person:test_parent')).toHaveLength(1)
    expect(single.persons.filter((person) => person.role === 'child')).toHaveLength(3)
  })
})

describe('pilotSummary (PL-REQ-12)', () => {
  it('names the test accounts, groups and children with the ledger ids', () => {
    const plan = buildPilotPlan('orly-testowo', profile(), '2026-12-01')
    const ids = new Map([
      ['group:1', 'g1'],
      ['person:test_coach', 'p-coach'],
      ['account:test_coach', 'u-coach'],
      ['child:1:1', 'c1'],
    ])
    const summary = pilotSummary(plan, { tenantId: 't', organizationId: 'o' }, (key) => ids.get(key) ?? null)
    expect(summary).toMatchObject({
      slug: 'orly-testowo',
      tenantId: 't',
      organizationId: 'o',
      anchorDate: '2026-12-01',
      placeId: null,
      groups: [
        { key: 'group:1', name: 'Żaki', id: 'g1', children: 9 },
        { key: 'group:2', name: 'Orliki', id: null, children: 9 },
      ],
      testCoach: { name: 'Marek Trener (test)', email: 'trener@pilot.example', personId: 'p-coach', userId: 'u-coach' },
      testParent: { name: 'Rodzic Testowy', personId: null, userId: null },
    })
    expect(summary.testChildren.map((child) => [child.group, child.personId])).toEqual([
      ['Żaki', 'c1'],
      ['Orliki', null],
    ])
  })

  it('names the calendar: the past match, the unsettled and cancelled sessions, the matches and the outlines', () => {
    const plan = buildPilotPlan('orly-testowo', profile(), '2026-12-01')
    const ids = new Map([
      ['match:past:1:session', 'm-past'],
      ['occurrence:1:2026-11-25', 'o-unsettled'],
      ['cancellation:1', 'o-cancelled'],
    ])
    const summary = pilotSummary(plan, { tenantId: 't', organizationId: 'o' }, (key) => ids.get(key) ?? null)
    expect(summary.pastMatch).toEqual({
      group: 'Żaki',
      date: '2026-11-28',
      start: '10:00',
      end: '11:30',
      occurrenceId: 'm-past',
      name: 'Mecz: Żaki – Sokoły Przykładowo',
      score: '3:1',
    })
    expect(summary.unsettledSession).toMatchObject({ group: 'Żaki', date: '2026-11-25', occurrenceId: 'o-unsettled' })
    expect(summary.cancelledSession).toMatchObject({ date: '2026-12-09', occurrenceId: 'o-cancelled' })
    expect(summary.cancelledSession.reason.length).toBeGreaterThan(3)
    expect(
      summary.upcomingMatches.map((match) => [match.group, match.date, match.start, match.confirmByHoursBefore]),
    ).toEqual([
      ['Żaki', '2026-12-13', '10:00', 48],
      ['Orliki', '2026-12-13', '12:00', 48],
    ])
    expect(summary.nextSessions.map((session) => [session.date, session.absent.length])).toEqual([
      ['2026-12-02', 2],
      ['2026-12-03', 2],
    ])
    expect(summary.oneOffSession).toBeNull()
    expect(summary.outlineTopics.series).toBe(plan.calendar.seriesOutline.topic)
    expect(summary.outlineTopics.session).toBe(plan.calendar.sessionOutline?.topic)
  })

  it('names the fees, the three unpaid children and the threads (phase 3)', () => {
    const plan = buildPilotPlan('orly-testowo', profile(), '2026-12-01')
    const unpaidKey = `charge:${plan.money.unpaidChildKeys[0].slice('child:'.length)}:2026-11`
    const ids = new Map([
      ['fee:1', 'f1'],
      [unpaidKey, 'ch-unpaid'],
      ['thread:1:1', 't1'],
      ['announcement:club', 'ann'],
    ])
    const summary = pilotSummary(plan, { tenantId: 't', organizationId: 'o' }, (key) => ids.get(key) ?? null)
    expect(summary.fees).toEqual({
      previousPeriod: '2026-11',
      currentPeriod: '2026-12',
      groups: [
        { group: 'Żaki', monthlyFee: 120, feeId: 'f1' },
        { group: 'Orliki', monthlyFee: 150, feeId: null },
      ],
      previousPaid: 15,
      previousUnpaid: 3,
      currentOpen: 18,
    })
    expect(summary.unpaidChildren).toHaveLength(3)
    expect(summary.unpaidChildren[0].chargeId).toBe('ch-unpaid')
    expect(summary.unpaidChildren.map((child) => child.name)).not.toContain(summary.testChildren[0].name)
    expect(summary.threads.map((thread) => [thread.group, thread.followUps, thread.threadId])).toEqual([
      ['Żaki', 1, 't1'],
      ['Żaki', 2, null],
      ['Orliki', 1, null],
      ['Orliki', 2, null],
    ])
    expect(summary.announcement).toEqual({ subject: 'Orły Testowo: ważne informacje dla rodziców', threadId: 'ann' })
  })

  it('names the one-off session and no session outline for one group without training soon', () => {
    const plan = buildPilotPlan(
      'solo',
      profile((raw) => {
        raw.groups = (raw.groups as unknown[]).slice(0, 1)
      }),
      // A Friday: the group trains on Monday and Wednesday.
      '2026-12-04',
    )
    const summary = pilotSummary(plan, { tenantId: 't', organizationId: 'o' }, () => 'id')
    expect(summary.oneOffSession).toEqual({
      group: 'Żaki',
      date: '2026-12-05',
      start: '17:00',
      end: '18:00',
      occurrenceId: 'id',
    })
    expect(summary.outlineTopics.session).toBeNull()
  })
})
