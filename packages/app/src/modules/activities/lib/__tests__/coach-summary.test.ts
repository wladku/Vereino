import { describe, expect, it } from '@jest/globals'
import en from '../../i18n/en.json'
import pl from '../../i18n/pl.json'
import {
  COACH_SUMMARY_DAY,
  coachSummaryGroupKey,
  coachSummaryMonth,
  coachSummaryVariables,
  monthTotals,
  recipientsByLocale,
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

describe('the notice text (#1606)', () => {
  const catalogs: Record<string, Record<string, string>> = { en, pl }
  // The platform's rendering: every `{name}` is replaced by its variable, nothing else (no plural forms).
  const render = (locale: string, key: string, variables: Record<string, string>) =>
    catalogs[locale][key].replace(/\{(\w+)\}/g, (match, name: string) => variables[name] ?? match)
  const monthNotice = { month: '2026-10', coaches: 1, sessions: 1, minutes: 414, substitutions: 1, unsettled: 2 }
  const ownNotice = { month: '2026-10', sessions: 12, minutes: 75, substitutions: 0, unsettled: 1 }

  it('writes the month by name and the numbers as the locale does', () => {
    expect(coachSummaryVariables('pl', monthNotice)).toEqual({
      month: 'październik 2026',
      coaches: '1',
      sessions: '1',
      hours: '6,9',
      substitutions: '1',
      unsettled: '2',
    })
    expect(coachSummaryVariables('en', monthNotice)).toEqual({
      month: 'October 2026',
      coaches: '1',
      sessions: '1',
      hours: '6.9',
      substitutions: '1',
      unsettled: '2',
    })
    // The own line has no coaches; hours round half up to one decimal (75 min → 1.3), whole hours keep the decimal.
    expect(coachSummaryVariables('en', ownNotice)).toEqual({
      month: 'October 2026',
      sessions: '12',
      hours: '1.3',
      substitutions: '0',
      unsettled: '1',
    })
    expect(coachSummaryVariables('pl', { ...ownNotice, minutes: 120, sessions: 12345 })).toMatchObject({
      hours: '2,0',
      sessions: '12\u00a0345',
    })
  })

  it('renders the month notice in Polish and English without a wrong plural', () => {
    const key = 'activities.notifications.coachSummaryMonth'
    expect(render('pl', `${key}.title`, coachSummaryVariables('pl', monthNotice))).toBe(
      'Podsumowanie trenerów za październik 2026',
    )
    expect(render('en', `${key}.title`, coachSummaryVariables('en', monthNotice))).toBe(
      'Coach summary for October 2026',
    )
    const polish = render('pl', `${key}.body`, coachSummaryVariables('pl', monthNotice))
    expect(polish).toContain('Prowadzący: 1, terminy: 1, godziny: 6,9, zastępstwa: 1; nierozliczone terminy: 2.')
    const english = render('en', `${key}.body`, coachSummaryVariables('en', monthNotice))
    expect(english).toContain('Coaches: 1, sessions: 1, hours: 6.9, substitutions: 1; sessions still unsettled: 2.')
    // Every count is labelled, so no number stands before a noun the interpolation cannot inflect (1 / 2–4 / 5+).
    for (const count of [1, 2, 5, 22]) {
      const figures = { ...monthNotice, coaches: count, sessions: count, substitutions: count, unsettled: count }
      for (const locale of ['pl', 'en']) {
        const text = render(locale, `${key}.body`, coachSummaryVariables(locale, figures))
        expect(text).not.toMatch(/\d \p{L}/u)
        expect(text).not.toMatch(/\{\w+\}/)
      }
    }
  })

  it('renders the own line in Polish and English', () => {
    const key = 'activities.notifications.coachSummaryOwn'
    expect(render('pl', `${key}.title`, coachSummaryVariables('pl', ownNotice))).toBe(
      'Twój miesiąc prowadzenia zajęć: październik 2026',
    )
    expect(render('en', `${key}.title`, coachSummaryVariables('en', ownNotice))).toBe(
      'Your coaching month: October 2026',
    )
    expect(render('pl', `${key}.body`, coachSummaryVariables('pl', ownNotice))).toContain(
      'Terminy: 12, godziny: 1,3, w zastępstwie: 0; nierozliczone terminy: 1.',
    )
    const english = render('en', `${key}.body`, coachSummaryVariables('en', ownNotice))
    expect(english).toContain('Sessions: 12, hours: 1.3, as a substitute: 0; sessions still unsettled: 1.')
    expect(english).not.toMatch(/\d \p{L}/u)
  })

  it('groups the recipients by locale, one batch each', () => {
    expect(
      recipientsByLocale([
        { userId: 'u3', locale: 'pl' },
        { userId: 'u1', locale: 'pl' },
        { userId: 'u2', locale: 'en' },
        { userId: 'u1', locale: 'pl' },
      ]),
    ).toEqual([
      ['en', ['u2']],
      ['pl', ['u1', 'u3']],
    ])
    expect(recipientsByLocale([])).toEqual([])
  })
})
