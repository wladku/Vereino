import { describe, expect, it } from '@jest/globals'
import {
  COACH_SUMMARY_DAY,
  coachSummaryGroupKey,
  coachSummaryMonth,
  monthTotals,
  sectionsByCoordinator,
  sessionsLed,
  summaryAudiences,
  type SummaryRow,
} from '../coach-summary'

const row = (personId: string, over: Partial<SummaryRow> = {}): SummaryRow => ({
  personId,
  takenOver: 0,
  minutesLed: 0,
  sessions: [],
  ...over,
})

describe('when the monthly coach summary is due (Q-CS08, BR-CS7)', () => {
  it('summarises the previous month from the 2nd on, also across a year, and nothing on the 1st', () => {
    expect(COACH_SUMMARY_DAY).toBe(2)
    expect(coachSummaryMonth('2026-12-01')).toBeNull()
    expect(coachSummaryMonth('2026-12-02')).toBe('2026-11')
    expect(coachSummaryMonth('2026-12-03')).toBe('2026-11')
    expect(coachSummaryMonth('2027-01-31')).toBe('2026-12')
  })
})

describe('the counts of the summary', () => {
  it('counts the sessions a coach led, never the ones handed over', () => {
    expect(sessionsLed(row('a', { sessions: [{ role: 'unit' }, { role: 'handed_over' }, { role: 'match' }] }))).toBe(2)
  })

  it('totals coaches, sessions led, minutes and substitutions over the rows', () => {
    expect(monthTotals([])).toEqual({ coaches: 0, sessions: 0, minutes: 0, substitutions: 0 })
    expect(
      monthTotals([
        row('marek', { minutesLed: 135, sessions: [{ role: 'unit' }, { role: 'handed_over' }, { role: 'trip' }] }),
        row('bartek', { takenOver: 1, minutesLed: 75, sessions: [{ role: 'taken_over' }] }),
      ]),
    ).toEqual({ coaches: 2, sessions: 3, minutes: 210, substitutions: 1 })
  })
})

describe('who gets which month notice', () => {
  it('gives the administrators the whole club and each coordinator, not an administrator, their sections', () => {
    const coordinators = sectionsByCoordinator(
      new Map([
        ['football', ['anna', 'ewa', 'admin']],
        ['swimming', ['ewa', 'olek']],
        ['tennis', []],
      ]),
    )
    expect(coordinators).toEqual(
      new Map([
        ['anna', ['football']],
        ['ewa', ['football', 'swimming']],
        ['admin', ['football']],
        ['olek', ['swimming']],
      ]),
    )
    coordinators.set('zofia', ['football'])
    coordinators.set('nobody', [])
    expect(summaryAudiences(['admin', 'admin2', 'admin'], coordinators)).toEqual([
      { sectionIds: null, personIds: ['admin', 'admin2'] },
      { sectionIds: ['football'], personIds: ['anna', 'zofia'] },
      { sectionIds: ['football', 'swimming'], personIds: ['ewa'] },
      { sectionIds: ['swimming'], personIds: ['olek'] },
    ])
  })

  it('leaves out an empty administrator audience', () => {
    expect(summaryAudiences([], new Map([['anna', ['swimming', 'football', 'swimming']]]))).toEqual([
      { sectionIds: ['football', 'swimming'], personIds: ['anna'] },
    ])
  })

  it('keys one notice per type and month', () => {
    expect(coachSummaryGroupKey('activities.coach_summary_month', '2026-11')).toBe(
      'activities.coach_summary_month:2026-11',
    )
  })
})
