import { describe, expect, it } from '@jest/globals'
import {
  COACH_UNITS_CSV_COLUMNS,
  coachUnitsCsv,
  coachUnitsCsvHeaders,
  countCoachUnits,
  csvSeparatorFor,
  groszToDecimal,
  monthLabel,
  minutesToHours,
  monthRange,
  ownCoachOf,
  priceCoachRow,
  sessionMinutes,
  shiftMonth,
  type CoachContract,
  type ReportSession,
} from '../coach-units'

const session = (id: string, over: Partial<ReportSession> = {}): ReportSession => ({
  id,
  date: '2026-11-03',
  type: 'training',
  isAway: false,
  leaderPersonId: 'marek',
  ownPersonId: 'marek',
  minutes: 60,
  ...over,
})

describe('the report month', () => {
  it('spans the first to the last day of a YYYY-MM month', () => {
    expect(monthRange('2026-11')).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(monthRange('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' })
    expect(monthRange('2026-13')).toBeNull()
    expect(monthRange('2026-1')).toBeNull()
  })

  it('moves by whole months across years and leaves an invalid month as it is', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('nope', 1)).toBe('nope')
  })

  it('takes the own coach from the first substitution entry, else the current coach', () => {
    expect(ownCoachOf('bartek', { previousCoachPersonId: 'marek' })).toBe('marek')
    expect(ownCoachOf('bartek', { previousCoachPersonId: null })).toBeNull()
    expect(ownCoachOf('marek', undefined)).toBe('marek')
  })
})

describe('counting units (DD-14, R04, AC-008)', () => {
  it('credits a substitution to the substitute and balances both rows against a manual count', () => {
    const rows = countCoachUnits([
      session('s1'),
      session('s2', { date: '2026-11-05', leaderPersonId: 'bartek' }),
      session('s3', { date: '2026-11-04', leaderPersonId: 'bartek', ownPersonId: 'bartek' }),
    ])
    const marek = rows.find((row) => row.personId === 'marek')
    const bartek = rows.find((row) => row.personId === 'bartek')
    expect(marek).toMatchObject({ planned: 2, handedOver: 1, takenOver: 0, balance: 1 })
    expect(bartek).toMatchObject({ planned: 1, handedOver: 0, takenOver: 1, balance: 2 })
    expect(marek?.sessions.map((entry) => [entry.id, entry.role])).toEqual([
      ['s1', 'unit'],
      ['s2', 'handed_over'],
    ])
    expect(bartek?.sessions.map((entry) => [entry.id, entry.role])).toEqual([
      ['s3', 'unit'],
      ['s2', 'taken_over'],
    ])
  })

  it('counts matches and away trips for whoever led them, and a session that had no coach as taken over', () => {
    const rows = countCoachUnits([
      session('m1', { type: 'match', isAway: true }),
      session('m2', { type: 'sparring' }),
      session('t1', { type: 'tournament', isAway: true }),
      session('o1', { type: 'other' }),
      session('n1', { ownPersonId: null, leaderPersonId: 'bartek' }),
      session('away', { isAway: true, leaderPersonId: 'bartek' }),
      session('x', { type: 'match', leaderPersonId: null }),
      session('y', { leaderPersonId: null, ownPersonId: null }),
    ])
    const marek = rows.find((row) => row.personId === 'marek')
    const bartek = rows.find((row) => row.personId === 'bartek')
    expect(marek).toMatchObject({ planned: 1, handedOver: 1, matches: 2, trips: 2, balance: 0 })
    expect(marek?.sessions.map((entry) => entry.role)).toEqual(['handed_over', 'match', 'match', 'trip'])
    expect(bartek).toMatchObject({ planned: 0, takenOver: 2, balance: 2, trips: 1 })
  })

  it('adds the minutes led and taken over (REQ-CS07, DD-CS09) without changing the units', () => {
    const rows = countCoachUnits([
      session('a', { minutes: 60 }),
      session('b', { minutes: 75, leaderPersonId: 'bartek' }),
      session('c', { minutes: 90, leaderPersonId: 'bartek', ownPersonId: 'bartek' }),
      session('m', { minutes: 105, type: 'match' }),
      session('t', { minutes: 240, type: 'tournament', isAway: true }),
      session('o', { minutes: 45, type: 'other' }),
      session('n', { minutes: 30, leaderPersonId: null }),
    ])
    const marek = rows.find((row) => row.personId === 'marek')
    const bartek = rows.find((row) => row.personId === 'bartek')
    // Marek led a, the match and the away tournament; the handed-over b, the plain `other` session and the session
    // that ended without a coach add nothing.
    expect(marek).toMatchObject({
      planned: 3,
      handedOver: 2,
      balance: 1,
      minutesLed: 60 + 105 + 240,
      minutesTakenOver: 0,
    })
    expect(bartek).toMatchObject({ planned: 1, takenOver: 1, balance: 2, minutesLed: 75 + 90, minutesTakenOver: 75 })
  })

  it('measures a session in whole minutes and shows minutes as hours with one decimal', () => {
    expect(sessionMinutes(new Date('2026-11-03T16:00:00Z'), new Date('2026-11-03T17:15:00Z'))).toBe(75)
    expect(sessionMinutes(new Date('2026-11-03T16:00:00Z'), new Date('2026-11-03T15:00:00Z'))).toBe(0)
    expect(minutesToHours(0)).toBe('0.0')
    expect(minutesToHours(75)).toBe('1.3')
    expect(minutesToHours(225)).toBe('3.8')
    expect(minutesToHours(90, ',')).toBe('1,5')
    expect(minutesToHours(-90)).toBe('-1.5')
  })
})

describe('pricing a row (R14)', () => {
  const units: CoachContract = {
    id: 'c1',
    validFrom: '2026-01-01',
    validTo: null,
    terms: { baseMonthly: 150000, unitRate: 8000, matchRate: 10000, travelRate: 5000 },
  }

  it('prices units_per_contract: base + units × rate + matches × rate + trips × rate', () => {
    const [row] = countCoachUnits([
      session('a'),
      session('b'),
      session('m', { type: 'match', isAway: true }),
      session('h', { leaderPersonId: 'bartek' }),
    ]).filter((found) => found.personId === 'marek')
    // base 1500 + 2 units × 80 + 1 match × 100 + 1 trip × 50 = 1810 zł
    expect(priceCoachRow(row, [units], 'units_per_contract')).toEqual({ amount: 181000, contractState: 'ok' })
  })

  it('prices fixed_base_adjusted: base − handed over + taken over + trips', () => {
    const fixed: CoachContract = { ...units, terms: { baseMonthly: 150000, sessionAmount: 6000, tripAmount: 4000 } }
    const rows = countCoachUnits([
      session('h', { leaderPersonId: 'bartek', isAway: true }),
      session('t', { ownPersonId: 'bartek', isAway: true }),
      session('o'),
    ])
    const marek = rows.find((row) => row.personId === 'marek')
    // base 1500 − 1 × 60 + 1 × 60 + 1 trip × 40 (the handed-over away session was Bartek's trip) = 1540 zł
    expect(marek && priceCoachRow(marek, [fixed], 'fixed_base_adjusted')).toEqual({
      amount: 154000,
      contractState: 'ok',
    })
  })

  it('prices each session by the contract of its day and takes the base from the latest contract', () => {
    const october = { ...units, id: 'old', validTo: '2026-11-15', terms: { ...units.terms, unitRate: 7000 } }
    const later = { ...units, id: 'new', validFrom: '2026-11-16', terms: { ...units.terms, baseMonthly: 160000 } }
    const [row] = countCoachUnits([session('a', { date: '2026-11-10' }), session('b', { date: '2026-11-20' })])
    expect(priceCoachRow(row, [october, later], 'units_per_contract')).toEqual({
      amount: 160000 + 7000 + 8000,
      contractState: 'ok',
    })
  })

  it('leaves the amount empty without a contract, without a base, off a contract day or with a missing rate', () => {
    const [row] = countCoachUnits([session('a'), session('o', { type: 'other' })])
    expect(priceCoachRow(row, [], 'units_per_contract')).toEqual({ amount: null, contractState: 'no_contract' })
    expect(priceCoachRow(row, [{ ...units, terms: { unitRate: 1 } }], 'units_per_contract')).toEqual({
      amount: null,
      contractState: 'incomplete',
    })
    expect(priceCoachRow(row, [{ ...units, validFrom: '2026-11-10' }], 'units_per_contract')).toEqual({
      amount: null,
      contractState: 'incomplete',
    })
    expect(priceCoachRow(row, [{ ...units, terms: { baseMonthly: 1 } }], 'units_per_contract')).toEqual({
      amount: null,
      contractState: 'incomplete',
    })
  })
})

describe('the CSV export', () => {
  it('writes grosz as a decimal amount', () => {
    expect(groszToDecimal(199000)).toBe('1990.00')
    expect(groszToDecimal(5)).toBe('0.05')
    expect(groszToDecimal(-6050)).toBe('-60.50')
    // A CSV split on `;` writes the amount with the hours' decimal comma (#1606).
    expect(groszToDecimal(199000, ',')).toBe('1990,00')
  })

  it('names a month in the locale (#1606)', () => {
    expect(monthLabel('2026-10', 'pl')).toBe('październik 2026')
    expect(monthLabel('2026-10', 'en')).toBe('October 2026')
    expect(monthLabel('2027-01', 'en')).toBe('January 2027')
  })

  it('has the AC columns, the amount only on request, the hours last, quoted and formula-safe names', () => {
    const row = {
      planned: 2,
      handedOver: 1,
      takenOver: 0,
      balance: 1,
      matches: 0,
      trips: 1,
      minutesLed: 135,
      minutesTakenOver: 0,
    }
    expect(
      coachUnitsCsv(
        [
          { ...row, coach: 'Kowalski, Jan', amount: 181000 },
          { ...row, coach: '=cmd "x"', amount: null },
        ],
        true,
      ),
    ).toBe(
      'coach,planned,given,taken,balance,matches,trips,amount,hours,hours_taken\r\n' +
        '"Kowalski, Jan",2,1,0,1,0,1,1810.00,2.3,0.0\r\n' +
        `"'=cmd ""x""",2,1,0,1,0,1,,2.3,0.0\r\n`,
    )
    expect(coachUnitsCsv([{ ...row, coach: 'Marek', amount: 5 }], false)).toBe(
      'coach,planned,given,taken,balance,matches,trips,hours,hours_taken\r\nMarek,2,1,0,1,0,1,2.3,0.0\r\n',
    )
  })

  it('picks the separator of the locale: `;` where decimals take a comma, else `,` (REQ-A06)', () => {
    expect(csvSeparatorFor('pl')).toBe(';')
    expect(csvSeparatorFor('de')).toBe(';')
    expect(csvSeparatorFor('en')).toBe(',')
  })

  it('takes the headers from the report columns in the user language, with English fallbacks', () => {
    const seen: string[] = []
    const headers = coachUnitsCsvHeaders((key, fallback) => {
      seen.push(key)
      return key.endsWith('.coach') ? 'Trener' : fallback
    })
    expect(headers).toEqual({
      coach: 'Trener',
      planned: 'Planned',
      given: 'Handed over',
      taken: 'Taken over',
      balance: 'Balance',
      matches: 'Matches',
      trips: 'Away trips',
      amount: 'Amount',
      hours: 'Hours led',
      hoursTaken: 'Hours as substitute',
    })
    expect(seen).toContain('activities.reports.coachUnits.columns.handedOver')
    expect(Object.keys(headers)).toEqual(Object.keys(COACH_UNITS_CSV_COLUMNS))
  })

  it('writes the localized headers with the `;` separator, quoting fields that hold it, hours with a comma', () => {
    const row = {
      planned: 2,
      handedOver: 1,
      takenOver: 0,
      balance: 1,
      matches: 0,
      trips: 1,
      minutesLed: 90,
      minutesTakenOver: 45,
    }
    const headers = { ...COACH_UNITS_CSV_COLUMNS, coach: 'Trener', planned: 'Zaplanowane', amount: 'Kwota; zł' }
    expect(
      coachUnitsCsv(
        [
          { ...row, coach: 'Kowalski, Jan', amount: 181000 },
          { ...row, coach: 'Nowak; Anna', amount: null },
        ],
        true,
        { headers, separator: ';' },
      ),
    ).toBe(
      'Trener;Zaplanowane;given;taken;balance;matches;trips;"Kwota; zł";hours;hours_taken\r\n' +
        'Kowalski, Jan;2;1;0;1;0;1;1810,00;1,5;0,8\r\n' +
        '"Nowak; Anna";2;1;0;1;0;1;;1,5;0,8\r\n',
    )
    expect(coachUnitsCsv([{ ...row, coach: 'Marek', amount: 5 }], false, { separator: ';' })).toBe(
      'coach;planned;given;taken;balance;matches;trips;hours;hours_taken\r\nMarek;2;1;0;1;0;1;1,5;0,8\r\n',
    )
  })
})
