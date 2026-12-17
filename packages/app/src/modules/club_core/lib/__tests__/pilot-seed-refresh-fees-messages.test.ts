import { describe, expect, it } from '@jest/globals'
import type { PilotRefreshFacts, PilotRefreshGroup } from '@/modules/foundation'
import { refreshThreadText } from '../pilot-seed/messages'
import {
  REFRESH_THREAD_FRESH_DAYS,
  refreshFees,
  refreshThreadParticipants,
  refreshThreads,
  refreshUnpaidPersons,
} from '../pilot-seed/refresh-fees-messages'
import { participantsOn } from '../pilot-seed/refresh'
import { seededRng } from '../pilot-seed/names'

const ANCHOR = '2026-12-14'
const key = (...parts: string[]) => ['refresh', ANCHOR, ...parts].join(':')

function facts(change?: (entry: PilotRefreshFacts) => void): PilotRefreshFacts {
  const entry: PilotRefreshFacts = {
    anchorDate: ANCHOR,
    now: '2026-12-14T10:00:00.000Z',
    timeZone: 'Europe/Warsaw',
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
  change?.(entry)
  return entry
}

function openMonth(personIds: (string | null)[], paid: string[] = []): PilotRefreshFacts['previousMonth'] {
  return {
    period: '2026-11',
    generationId: 'generation-11',
    charges: personIds.map((personId, index) => ({
      id: `charge-${String(index)}`,
      personId,
      paid: paid.includes(`charge-${String(index)}`),
    })),
  }
}

function group(id: string, overrides: Partial<PilotRefreshGroup> = {}) {
  return {
    id,
    name: `Grupa ${id}`,
    kind: 'team',
    createdAt: '2026-01-01T00:00:00.000Z',
    participants: [
      { personId: `${id}-a`, validFrom: '2026-01-01', validTo: null },
      { personId: `${id}-b`, validFrom: '2026-01-01', validTo: '2026-12-01' },
    ],
    coachIds: [`${id}-coach`, 'test-coach'],
    seriesRow: { sectionId: 'section-1' },
    ...overrides,
  }
}

describe('pilot club refresh, fees (PF-REQ-08, #1608 phase 2)', () => {
  it('draws distinct unpaid persons, never a ward of the test parent, in charge order', () => {
    const chosen = refreshUnpaidPersons(seededRng('x'), ['a', 'b', 'a', 'c', 'd', 'e'], ['b'], 3)
    expect(chosen).toHaveLength(3)
    expect(chosen).not.toContain('b')
    expect(new Set(chosen).size).toBe(3)
    const order = ['a', 'c', 'd', 'e'].filter((id) => chosen.includes(id))
    expect(chosen).toEqual(order)
    // Fewer free persons than asked: every free one.
    expect(refreshUnpaidPersons(seededRng('x'), ['a', 'b'], ['b'], 3)).toEqual(['a'])
  })

  it('generates the anchor month only when the club has a fee and the month has no generation', () => {
    expect(
      refreshFees(
        facts((entry) => (entry.hasFees = true)),
        key,
      ).generation,
    ).toEqual({
      key: `refresh:${ANCHOR}:generation:2026-12`,
      period: '2026-12',
    })
    expect(refreshFees(facts(), key).generation).toBeNull()
    const generated = facts((entry) => {
      entry.hasFees = true
      entry.generatedPeriods = ['2026-11', '2026-12']
    })
    expect(refreshFees(generated, key).generation).toBeNull()
  })

  it('pays a fully open previous month except three persons, in its first ten days', () => {
    const people = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'test-ward', null]
    const fees = refreshFees(
      facts((entry) => {
        entry.previousMonth = openMonth(people)
        entry.testParentWardIds = ['test-ward']
      }),
      key,
    )
    expect(fees.unpaidPersonIds).toHaveLength(3)
    expect(fees.unpaidPersonIds).not.toContain('test-ward')
    // Eight charges, three persons unpaid; the charge without a debtor is paid.
    expect(fees.payments).toHaveLength(5)
    expect(fees.payments.map((payment) => payment.chargeId)).toContain('charge-7')
    for (const payment of fees.payments) {
      expect(payment.key).toBe(`refresh:${ANCHOR}:payment:${payment.chargeId}`)
      expect(payment.paidOn).toMatch(/^2026-11-(0[1-9]|10)$/)
      expect(payment.reference).toBe(payment.method === 'transfer' ? 'Składka 2026-11' : null)
    }
    // Deterministic for the anchor's month.
    const again = refreshFees(
      facts((entry) => {
        entry.previousMonth = openMonth(people)
        entry.testParentWardIds = ['test-ward']
      }),
      key,
    )
    expect(again).toEqual(fees)
  })

  it('leaves a previous month alone when any charge carries a payment, when it has no charge or no generation', () => {
    const paidOne = refreshFees(
      facts((entry) => (entry.previousMonth = openMonth(['a', 'b'], ['charge-1']))),
      key,
    )
    expect(paidOne).toEqual({ generation: null, payments: [], unpaidPersonIds: [] })
    expect(
      refreshFees(
        facts((entry) => (entry.previousMonth = openMonth([]))),
        key,
      ).payments,
    ).toEqual([])
    expect(refreshFees(facts(), key).payments).toEqual([])
  })

  it('draws both payment methods over many charges', () => {
    const many = Array.from({ length: 40 }, (_, index) => `p${String(index)}`)
    const methods = new Set(
      refreshFees(
        facts((entry) => (entry.previousMonth = openMonth(many))),
        key,
      ).payments.map((p) => p.method),
    )
    expect(methods).toEqual(new Set(['transfer', 'cash']))
  })
})

describe('pilot club refresh, messages (PF-REQ-09, #1608 phase 2)', () => {
  it('rotates the thread text by the anchor day', () => {
    const texts = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'].map((date) =>
      refreshThreadText('Orlik', date),
    )
    expect(new Set(texts.slice(0, 4).map((text) => text.subject)).size).toBe(4)
    expect(texts[4]).toEqual(texts[0])
    for (const text of texts) {
      expect(text.subject.startsWith('Orlik: ')).toBe(true)
      expect(text.body.length).toBeGreaterThan(0)
    }
  })

  it('makes the author, the participants, their guardians and the coaches the participants', () => {
    const rows = refreshThreadParticipants(
      { coachIds: ['coach-1', 'author'] },
      ['child-1', 'child-2'],
      { 'child-1': ['parent-1', 'parent-2'], 'child-2': ['parent-1'] },
      'author',
    )
    expect(rows).toEqual([
      { personId: 'author', reasons: ['author'] },
      { personId: 'child-1', reasons: ['participant'] },
      { personId: 'parent-1', reasons: ['guardian'] },
      { personId: 'parent-2', reasons: ['guardian'] },
      { personId: 'child-2', reasons: ['participant'] },
      { personId: 'coach-1', reasons: ['coach'] },
    ])
    // A guardian who also coaches carries both reasons, sorted.
    const both = refreshThreadParticipants({ coachIds: ['parent-1'] }, ['child-1'], { 'child-1': ['parent-1'] }, 'a')
    expect(both.find((row) => row.personId === 'parent-1')?.reasons).toEqual(['coach', 'guardian'])
  })

  it('adds a thread to each group without one from the last 7 days, dated 09:00 or the run when earlier', () => {
    const groups = [group('g1'), group('g2'), group('g3')]
    const input = { key, testCoachId: 'test-coach', participantsOn }
    const recent = facts((entry) => {
      entry.lastThreadDateOf = { g1: '2026-12-07', g2: '2026-12-06' }
      entry.guardiansOf = { 'g2-a': ['g2-a-parent'] }
    })
    const threads = refreshThreads(recent, groups, input)
    expect(REFRESH_THREAD_FRESH_DAYS).toBe(7)
    expect(threads.map((thread) => thread.groupId)).toEqual(['g2', 'g3'])
    const [second] = threads
    expect(second).toMatchObject({
      key: `refresh:${ANCHOR}:thread:g2`,
      sectionId: 'section-1',
      authorPersonId: 'test-coach',
      ...refreshThreadText('Grupa g2', ANCHOR),
      // 09:00 in Warsaw (CET) is 08:00 UTC, before the run's instant.
      at: '2026-12-14T08:00:00.000Z',
    })
    // The membership that ended before the anchor is no participant.
    expect(second.participants.map((row) => row.personId)).toEqual(['test-coach', 'g2-a', 'g2-a-parent', 'g2-coach'])
    const early = facts((entry) => (entry.now = '2026-12-14T03:00:00.000Z'))
    expect(refreshThreads(early, [group('g1')], input)[0].at).toBe('2026-12-14T03:00:00.000Z')
  })
})
