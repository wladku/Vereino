import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  birthYearFit,
  birthYearsOf,
  fitRuleOf,
  fitsAgeCategory,
  fitsAgeRange,
  fitsRule,
  referenceYear,
  sortYoungestFirst,
  youngestAge,
} from '../age-fit.ts'

const orlik = { uFrom: 10, uTo: 11 }
const senior = { uFrom: 20, uTo: null }
const skrzaty = { ageFrom: 6, ageTo: 7 }

test('referenceYear is the season start year, else the fallback date year', () => {
  assert.equal(referenceYear('2026-09-01', '2027-03-15'), 2026)
  assert.equal(referenceYear(null, '2027-03-15'), 2027)
})

test('birthYearsOf gives the birth years of a closed and an open range', () => {
  assert.deepEqual(birthYearsOf(orlik, 2026), { from: 2016, to: 2017 })
  assert.deepEqual(birthYearsOf(senior, 2026), { from: null, to: 2007 })
})

test('fitsAgeCategory counts by birth year in the reference year', () => {
  assert.deepEqual(
    [2015, 2016, 2017, 2018].map((year) => fitsAgeCategory(year, orlik, 2026)),
    [false, true, true, false],
  )
  assert.deepEqual(
    [1980, 2007, 2008].map((year) => fitsAgeCategory(year, senior, 2026)),
    [true, true, false],
  )
})

test('fitsAgeRange counts completed years on the date with open bounds', () => {
  assert.equal(fitsAgeRange('2020-09-01', '2026-09-01', skrzaty), true)
  assert.equal(fitsAgeRange('2020-09-01', '2026-08-31', skrzaty), false)
  assert.equal(fitsAgeRange('2018-09-01', '2026-09-01', skrzaty), false)
  assert.equal(fitsAgeRange('2015-01-01', '2026-09-01', { ageFrom: 6, ageTo: null }), true)
  assert.equal(fitsAgeRange('2024-01-01', '2026-09-01', { ageFrom: null, ageTo: 7 }), true)
  assert.equal(fitsAgeRange('2010-01-01', '2026-09-01', { ageFrom: null, ageTo: 7 }), false)
  assert.equal(fitsAgeRange('2020-01-01', '2026-09-01', { ageFrom: null, ageTo: null }), null)
  assert.equal(fitsAgeRange(null, '2026-09-01', skrzaty), null)
})

test('fitRuleOf prefers the category range, then the ages, else null', () => {
  assert.deepEqual(fitRuleOf(orlik, 2026, { ageFrom: 9, ageTo: 11 }), {
    kind: 'birth_years',
    uFrom: 10,
    uTo: 11,
    referenceYear: 2026,
    from: 2016,
    to: 2017,
  })
  assert.deepEqual(fitRuleOf(null, 2026, skrzaty), { kind: 'age', ageFrom: 6, ageTo: 7 })
  assert.deepEqual(fitRuleOf(null, 2026, { ageFrom: null, ageTo: 7 }), { kind: 'age', ageFrom: null, ageTo: 7 })
  assert.equal(fitRuleOf(null, 2026, { ageFrom: null, ageTo: null }), null)
})

test('fitsRule applies the birth-year or the age rule', () => {
  const byYear = fitRuleOf(orlik, 2026, { ageFrom: 30, ageTo: 40 })
  assert.equal(fitsRule('2017-12-31', '2026-09-01', byYear), true)
  assert.equal(fitsRule('2015-12-31', '2026-09-01', byYear), false)
  const byAge = fitRuleOf(null, 2026, skrzaty)
  assert.equal(fitsRule('2020-09-01', '2026-09-01', byAge), true)
  assert.equal(fitsRule('2020-09-01', '2026-08-31', byAge), false)
  assert.equal(fitsRule(null, '2026-09-01', byYear), null)
  assert.equal(fitsRule('2017-01-01', '2026-09-01', null), null)
})

test('birthYearFit takes a whole birth year for a category rule, or none (#1448)', () => {
  const rule = fitRuleOf(orlik, 2026, { ageFrom: null, ageTo: null })
  assert.deepEqual(birthYearFit(2016, '2026-09-01', rule), { kind: 'all' })
  assert.equal(birthYearFit(2018, '2026-09-01', rule), null)
})

test('birthYearFit splits a year at the day of the reference date for an age rule (#1448)', () => {
  const rule = { kind: 'age', ageFrom: 6, ageTo: 7 }
  // On 2026-09-01: born 2019 → 7 (by 1 Sep) or 6; born 2020 → 6 (by 1 Sep) or 5; born 2018 → 8 or 7.
  assert.deepEqual(birthYearFit(2019, '2026-09-01', rule), { kind: 'all' })
  assert.deepEqual(birthYearFit(2020, '2026-09-01', rule), { kind: 'until', date: '2020-09-01' })
  assert.deepEqual(birthYearFit(2018, '2026-09-01', rule), { kind: 'from', date: '2018-09-02' })
  assert.equal(birthYearFit(2021, '2026-09-01', rule), null)
  // The split agrees with fitsRule on both sides of the day.
  assert.equal(fitsRule('2020-09-01', '2026-09-01', rule), true)
  assert.equal(fitsRule('2020-09-02', '2026-09-01', rule), false)
  assert.equal(fitsRule('2018-09-01', '2026-09-01', rule), false)
  assert.equal(fitsRule('2018-09-02', '2026-09-01', rule), true)
})

test('birthYearFit splits at 28 February when the reference day is 29 February of a leap year (#1448)', () => {
  const rule = { kind: 'age', ageFrom: 6, ageTo: null }
  assert.deepEqual(birthYearFit(2022, '2028-02-29', rule), { kind: 'until', date: '2022-02-28' })
})

test('birthYearFit is null without a rule or for a year outside 1–9999 (#1448)', () => {
  const rule = { kind: 'age', ageFrom: 6, ageTo: 7 }
  assert.equal(birthYearFit(2019, '2026-09-01', null), null)
  assert.equal(birthYearFit(0, '2026-09-01', rule), null)
  assert.equal(birthYearFit(10000, '2026-09-01', rule), null)
  assert.equal(birthYearFit(2019.5, '2026-09-01', rule), null)
})

test('youngestAge takes a team category range first, else the ages, else null (#1676)', () => {
  assert.equal(youngestAge({ uFrom: 6, uTo: 7 }, { ageFrom: 12, ageTo: 13 }), 5)
  assert.equal(youngestAge(null, skrzaty), 6)
  assert.equal(youngestAge(null, { ageFrom: null, ageTo: 9 }), 0)
  assert.equal(youngestAge(null, { ageFrom: null, ageTo: null }), null)
})

test('sortYoungestFirst orders by youngest age, ageless last, then name, then id (#1676)', () => {
  const groups = [
    { id: 'g1', name: 'Juniorzy młodsi', youngestAge: 15 },
    { id: 'g2', name: 'Młodziki', youngestAge: 11 },
    { id: 'g9', name: 'Bez wieku B', youngestAge: null },
    { id: 'g3', name: 'Orliki', youngestAge: 9 },
    { id: 'g4', name: 'Skrzaty', youngestAge: 5 },
    { id: 'g8', name: 'Bez wieku A', youngestAge: null },
    { id: 'g6', name: 'Żaki', youngestAge: 7 },
    { id: 'g7', name: 'Orliki', youngestAge: 9 },
    { id: 'g5', name: 'Trampkarze starsi', youngestAge: 13 },
    { id: 'g0', name: 'Orliki', youngestAge: 9 },
    { id: 'g10', name: 'Adepci', youngestAge: 9 },
  ]
  const sorted = sortYoungestFirst(groups, (group) => group)
  assert.deepEqual(
    sorted.map((group) => group.id),
    ['g4', 'g6', 'g10', 'g0', 'g3', 'g7', 'g2', 'g5', 'g1', 'g8', 'g9'],
  )
  assert.equal(groups[0].id, 'g1', 'the input is not reordered')
  const same = [
    { id: 'a', name: 'X', youngestAge: 1 },
    { id: 'a', name: 'X', youngestAge: 1 },
  ]
  assert.deepEqual(
    sortYoungestFirst(same, (group) => group),
    same,
  )
})
