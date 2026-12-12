import { describe, expect, it } from '@jest/globals'
import {
  agelessGroups,
  birthYearHref,
  birthYearParam,
  finderBlockOf,
  finderMatches,
  finderYears,
  isChildBirthYear,
  lowestFee,
  sectionTileFacts,
  type PublicFinderBlock,
  type PublicFinderGroup,
} from '../public-finder'

function group(id: string, overrides: Partial<PublicFinderGroup> = {}): PublicFinderGroup {
  return {
    id,
    name: id,
    kind: 'class',
    sectionSlug: 'judo',
    ageFrom: null,
    ageTo: null,
    ageCategory: null,
    fitRule: null,
    series: [],
    fees: [],
    signUpPath: null,
    ...overrides,
  }
}

// Reference date 2026-09-01: a team U-10–U-11 of season 2026 (born 2016–2017) and a class group aged 6–7.
const block: PublicFinderBlock = {
  referenceDate: '2026-09-01',
  groups: [
    group('orlik', {
      kind: 'team',
      fitRule: { kind: 'birth_years', uFrom: 10, uTo: 11, referenceYear: 2026, from: 2016, to: 2017 },
    }),
    group('skrzaty', { fitRule: { kind: 'age', ageFrom: 6, ageTo: 7 } }),
    group('open'),
  ],
}

describe('finderBlockOf', () => {
  it('keeps a well-formed block', () => {
    expect(finderBlockOf(block)).toEqual(block)
  })

  it('drops a missing or malformed block', () => {
    expect(finderBlockOf(undefined)).toBeNull()
    expect(finderBlockOf('finder')).toBeNull()
    expect(finderBlockOf({ referenceDate: 'soon', groups: [group('a')] })).toBeNull()
    expect(finderBlockOf({ referenceDate: '2026-09-01', groups: 'none' })).toBeNull()
    expect(finderBlockOf({ referenceDate: '2026-09-01', groups: [] })).toBeNull()
  })
})

describe('birthYearParam', () => {
  it('reads one four-digit year', () => {
    expect(birthYearParam({ rocznik: '2017' })).toBe(2017)
  })

  it('ignores anything else', () => {
    expect(birthYearParam(undefined)).toBeNull()
    expect(birthYearParam({})).toBeNull()
    expect(birthYearParam({ rocznik: ['2017', '2018'] })).toBeNull()
    expect(birthYearParam({ rocznik: '17' })).toBeNull()
    expect(birthYearParam({ rocznik: '2017a' })).toBeNull()
    expect(birthYearParam({ rocznik: '0999' })).toBeNull()
  })
})

describe('birthYearHref', () => {
  it('puts the year in the query', () => {
    expect(birthYearHref('/p/klub', 2017)).toBe('/p/klub?rocznik=2017')
  })
})

describe('finderMatches', () => {
  it('lists the groups that take the year, with how much of it', () => {
    expect(finderMatches(block, 2017).map(({ group, fit }) => [group.id, fit])).toEqual([['orlik', { kind: 'all' }]])
    expect(finderMatches(block, 2019).map(({ group, fit }) => [group.id, fit])).toEqual([['skrzaty', { kind: 'all' }]])
    expect(finderMatches(block, 2018).map(({ group, fit }) => [group.id, fit])).toEqual([
      ['skrzaty', { kind: 'from', date: '2018-09-02' }],
    ])
    expect(finderMatches(block, 2020).map(({ group, fit }) => [group.id, fit])).toEqual([
      ['skrzaty', { kind: 'until', date: '2020-09-01' }],
    ])
  })

  it('finds nothing for a year no group takes', () => {
    expect(finderMatches(block, 2021)).toEqual([])
  })

  it('finds nothing for a year outside the ages of a child, even in an open-ended group', () => {
    const open: PublicFinderBlock = {
      referenceDate: '2026-09-01',
      groups: [group('chess', { fitRule: { kind: 'age', ageFrom: 7, ageTo: null } })],
    }
    expect(finderMatches(open, 2008).map(({ group }) => group.id)).toEqual(['chess'])
    expect(finderMatches(open, 2007)).toEqual([])
    expect(finderMatches(open, 1900)).toEqual([])
    expect(finderMatches(open, 1990)).toEqual([])
  })
})

describe('isChildBirthYear', () => {
  it('takes the birth years of a child aged 3–17 on the reference date, either side of the day', () => {
    expect(isChildBirthYear(block, 2023)).toBe(true)
    expect(isChildBirthYear(block, 2008)).toBe(true)
    expect(isChildBirthYear(block, 2024)).toBe(false)
    expect(isChildBirthYear(block, 2007)).toBe(false)
    expect(isChildBirthYear(block, 2030)).toBe(false)
    expect(isChildBirthYear(block, 9999)).toBe(false)
    expect(isChildBirthYear(block, 1900)).toBe(false)
  })
})

describe('agelessGroups', () => {
  it('lists the groups without ages, in the block order', () => {
    expect(agelessGroups(block).map(({ id }) => id)).toEqual(['open'])
  })

  it('is empty when every group has ages', () => {
    expect(agelessGroups({ ...block, groups: block.groups.slice(0, 2) })).toEqual([])
  })
})

describe('finderYears', () => {
  it('lists the child years some group takes, youngest first', () => {
    expect(finderYears(block)).toEqual([2020, 2019, 2018, 2017, 2016])
  })

  it('adds a chosen child year no group takes', () => {
    expect(finderYears(block, 2021)).toEqual([2021, 2020, 2019, 2018, 2017, 2016])
    expect(finderYears(block, 2017)).toEqual([2020, 2019, 2018, 2017, 2016])
  })

  it('adds no chip for a chosen year outside the ages of a child', () => {
    for (const chosen of [2030, 9999, 1900, 1990]) {
      expect(finderYears(block, chosen)).toEqual([2020, 2019, 2018, 2017, 2016])
    }
  })

  it('stays within the ages of a child', () => {
    const adults: PublicFinderBlock = {
      referenceDate: '2026-09-01',
      groups: [group('adults', { fitRule: { kind: 'age', ageFrom: 18, ageTo: null } })],
    }
    // Born 2008: 18 by 1 September, else 17 — the oldest child year; 2007 is an adult either way.
    expect(finderYears(adults)).toEqual([2008])
  })
})

describe('lowestFee', () => {
  it('is null without fees', () => {
    expect(lowestFee([])).toBeNull()
  })

  it('prefers the lowest monthly fee', () => {
    expect(
      lowestFee([
        { amount: 5000, currency: 'PLN', period: 'one_off' },
        { amount: 15000, currency: 'PLN', period: 'monthly' },
        { amount: 12000, currency: 'PLN', period: 'monthly' },
      ]),
    ).toEqual({ fee: { amount: 12000, currency: 'PLN', period: 'monthly' }, several: true })
  })

  it('keeps the first fee when a later one is not lower', () => {
    expect(
      lowestFee([
        { amount: 12000, currency: 'PLN', period: 'monthly' },
        { amount: 12000, currency: 'PLN', period: 'monthly' },
        { amount: 15000, currency: 'PLN', period: 'monthly' },
      ])?.fee.amount,
    ).toBe(12000)
  })

  it('takes the lowest fee of any period without a monthly one', () => {
    expect(lowestFee([{ amount: 3000, currency: 'PLN', period: 'per_occurrence' }])).toEqual({
      fee: { amount: 3000, currency: 'PLN', period: 'per_occurrence' },
      several: false,
    })
  })
})

describe('sectionTileFacts', () => {
  const years = (from: number | null, to: number) =>
    ({ kind: 'birth_years', uFrom: 10, uTo: 11, referenceYear: 2026, from, to }) as const
  const ages = (ageFrom: number | null, ageTo: number | null) => ({ kind: 'age', ageFrom, ageTo }) as const
  const of = (...groups: PublicFinderGroup[]): PublicFinderBlock => ({ referenceDate: '2026-09-01', groups })

  it('has no facts without a block or a group of the section', () => {
    const none = { age: null, weekdays: [], fee: null }
    expect(sectionTileFacts(null, 'judo')).toEqual(none)
    expect(sectionTileFacts(of(group('a', { sectionSlug: 'basen', fitRule: ages(4, 6) })), 'judo')).toEqual(none)
  })

  it('spans the ages of the class groups and skips a group without ages', () => {
    const block = of(
      group('a', { fitRule: ages(6, 9) }),
      group('b', { fitRule: ages(4, 14) }),
      group('c', { fitRule: ages(10, 12) }),
      group('open'),
    )
    expect(sectionTileFacts(block, 'judo').age).toEqual({ kind: 'age', from: 4, to: 14 })
  })

  it('keeps an open end open and drops ages open at both ends', () => {
    expect(
      sectionTileFacts(of(group('a', { fitRule: ages(6, 9) }), group('b', { fitRule: ages(7, null) })), 'judo').age,
    ).toEqual({ kind: 'age', from: 6, to: null })
    expect(
      sectionTileFacts(of(group('a', { fitRule: ages(null, 9) }), group('b', { fitRule: ages(7, null) })), 'judo').age,
    ).toBeNull()
  })

  it('spans the birth years of the teams, open when one team takes every older year', () => {
    expect(
      sectionTileFacts(
        of(group('a', { fitRule: years(2016, 2017) }), group('b', { fitRule: years(2012, 2013) })),
        'judo',
      ).age,
    ).toEqual({ kind: 'birth_years', from: 2012, to: 2017 })
    expect(
      sectionTileFacts(
        of(group('a', { fitRule: years(2016, 2017) }), group('b', { fitRule: years(null, 2010) })),
        'judo',
      ).age,
    ).toEqual({ kind: 'birth_years', from: null, to: 2017 })
  })

  it('shows no age for a section that mixes birth years and ages', () => {
    expect(
      sectionTileFacts(of(group('a', { fitRule: years(2016, 2017) }), group('b', { fitRule: ages(6, 9) })), 'judo').age,
    ).toBeNull()
  })

  it('lists each weekday once, Monday first, an unknown code last', () => {
    const series = (weekdays: string[]) => ({ weekdays, startTime: '17:00', endTime: '18:00', place: null })
    const block = of(
      group('a', { series: [series(['SA', 'TU']), series(['XX'])] }),
      group('b', { series: [series(['TH', 'TU', 'MO'])] }),
      group('c', { series: [series(['AA'])] }),
    )
    expect(sectionTileFacts(block, 'judo').weekdays).toEqual(['MO', 'TU', 'TH', 'SA', 'AA', 'XX'])
  })

  it('takes the lowest monthly fee across the groups', () => {
    const block = of(
      group('a', { fees: [{ amount: 18000, currency: 'PLN', period: 'monthly' }] }),
      group('b', {
        fees: [
          { amount: 15000, currency: 'PLN', period: 'monthly' },
          { amount: 5000, currency: 'PLN', period: 'one_off' },
        ],
      }),
    )
    expect(sectionTileFacts(block, 'judo').fee).toEqual({
      fee: { amount: 15000, currency: 'PLN', period: 'monthly' },
      several: true,
    })
  })
})
