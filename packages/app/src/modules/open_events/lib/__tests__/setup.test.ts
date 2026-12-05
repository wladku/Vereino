import { describe, expect, it } from '@jest/globals'
import { blankToNull, normalisePartnerClubs, planCategories, setupProblem, type SetupInput } from '../setup'

const facts = { isPublic: true, status: 'planned', startsAt: '2026-12-13T09:00:00.000Z' }
const team = { kind: 'team' as const, birthYearFrom: 2016, birthYearTo: 2016 }
const valid: SetupInput = { signupEnabled: true, signupClosesAt: '2026-12-10T19:00:00.000Z', categories: [team] }

describe('setupProblem (REQ-OE01, BR-OE6)', () => {
  it('accepts a valid set-up', () => {
    expect(setupProblem(valid, facts)).toBeNull()
    expect(setupProblem({ ...valid, signupClosesAt: facts.startsAt }, facts)).toBeNull()
    expect(setupProblem(valid, { ...facts, startsAt: null })).toBeNull()
    expect(
      setupProblem(
        { ...valid, categories: [{ kind: 'individual', birthYearFrom: 2014, birthYearTo: 2016, feeMember: 0 }] },
        facts,
      ),
    ).toBeNull()
  })

  it('accepts a draft with sign-up off on a non-public event without deadline or categories', () => {
    expect(
      setupProblem({ signupEnabled: false, signupClosesAt: null, categories: [] }, { ...facts, isPublic: false }),
    ).toBeNull()
  })

  it('refuses a cancelled event, a non-public one, a missing deadline and a deadline after the start', () => {
    expect(setupProblem(valid, { ...facts, status: 'cancelled' })).toEqual({ code: 'event_cancelled' })
    expect(setupProblem(valid, { ...facts, isPublic: false })).toEqual({
      code: 'event_not_public',
      field: 'signupEnabled',
    })
    expect(setupProblem({ ...valid, signupClosesAt: null }, facts)).toEqual({
      code: 'deadline_required',
      field: 'signupClosesAt',
    })
    expect(setupProblem({ ...valid, signupClosesAt: '2026-12-13T09:00:01.000Z' }, facts)).toEqual({
      code: 'deadline_after_start',
      field: 'signupClosesAt',
    })
  })

  it('refuses sign-up without categories and invalid categories', () => {
    expect(setupProblem({ ...valid, categories: [] }, facts)).toEqual({
      code: 'categories_required',
      field: 'categories',
    })
    expect(setupProblem({ ...valid, categories: [team, { ...team, birthYearFrom: 2017 }] }, facts)).toEqual({
      code: 'category_years_invalid',
      field: 'categories.1.birthYearTo',
    })
    expect(setupProblem({ ...valid, categories: [{ ...team, feeMember: 100 }] }, facts)).toEqual({
      code: 'category_member_fee_team',
      field: 'categories.0.feeMember',
    })
  })
})

describe('planCategories', () => {
  it('keeps, creates and removes in the input order', () => {
    const plan = planCategories(['a', 'b', 'c'], [{ id: 'c' }, { id: null }, { id: 'a' }, {}])
    expect(plan).toEqual({
      keep: [
        { id: 'c', input: { id: 'c' }, sortOrder: 0 },
        { id: 'a', input: { id: 'a' }, sortOrder: 2 },
      ],
      create: [
        { input: { id: null }, sortOrder: 1 },
        { input: {}, sortOrder: 3 },
      ],
      remove: ['b'],
      unknownIndex: null,
    })
  })

  it('names the first unknown or repeated id', () => {
    expect(planCategories(['a'], [{ id: 'a' }, { id: 'x' }]).unknownIndex).toBe(1)
    expect(planCategories(['a'], [{ id: 'a' }, { id: 'a' }]).unknownIndex).toBe(1)
  })
})

describe('normalisePartnerClubs (DD-OE10)', () => {
  it('trims, drops blanks and duplicates, keeps ids and makes new ones', () => {
    let next = 0
    const newId = () => `new-${String(++next)}`
    expect(
      normalisePartnerClubs(
        [
          { id: 'p1', name: '  KS  Wola ', institutionId: 'i1' },
          { name: 'ks wola' },
          { name: '   ' },
          { name: 'Sparta', institutionId: null },
          { id: null, name: 'Orlik' },
        ],
        newId,
      ),
    ).toEqual([
      { id: 'p1', name: 'KS Wola', institutionId: 'i1' },
      { id: 'new-1', name: 'Sparta', institutionId: null },
      { id: 'new-2', name: 'Orlik', institutionId: null },
    ])
  })
})

describe('blankToNull', () => {
  it('turns blanks into null and trims the rest', () => {
    expect(blankToNull(undefined)).toBeNull()
    expect(blankToNull(null)).toBeNull()
    expect(blankToNull('  ')).toBeNull()
    expect(blankToNull(' a ')).toBe('a')
  })
})
