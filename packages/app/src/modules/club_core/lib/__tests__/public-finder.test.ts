import { describe, expect, it } from '@jest/globals'
import {
  birthYearHref,
  birthYearParam,
  finderBlockOf,
  finderMatches,
  finderYears,
  lowestFee,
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
})

describe('finderYears', () => {
  it('lists the child years some group takes, youngest first', () => {
    expect(finderYears(block)).toEqual([2020, 2019, 2018, 2017, 2016])
  })

  it('adds a chosen year outside them', () => {
    expect(finderYears(block, 2021)).toEqual([2021, 2020, 2019, 2018, 2017, 2016])
    expect(finderYears(block, 2017)).toEqual([2020, 2019, 2018, 2017, 2016])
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
