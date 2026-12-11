import { describe, expect, it } from '@jest/globals'
import {
  DEPARTURE_CONTRIBUTOR_TOKEN_PREFIX,
  departureContributorTokenOf,
  extraDepartureContributorModules,
} from '../departure-contributors'

describe('departure contributors of optional modules (#1410)', () => {
  it('builds the token of a module', () => {
    expect(departureContributorTokenOf('groups')).toBe('people.departure.groups')
    expect(DEPARTURE_CONTRIBUTOR_TOKEN_PREFIX).toBe('people.departure.')
  })

  it('returns the registered modules outside the list, sorted by module id', () => {
    const tokens = [
      'people.departure.zeta',
      'em',
      'people.departure.groups',
      'people.departure.alpha_2',
      'people.departure.beta',
      'people.dataExport.gamma',
    ]
    expect(extraDepartureContributorModules(tokens, ['groups', 'payments'])).toEqual(['alpha_2', 'beta', 'zeta'])
  })

  it('ignores tokens whose suffix is no module id and lists each module once', () => {
    const tokens = new Set([
      'people.departure.',
      'people.departure.a.b',
      'people.departure.Upper',
      'people.departure.1st',
      'people.departure_requests.file',
      'people.departure.ok',
    ])
    expect(extraDepartureContributorModules([...tokens, 'people.departure.ok'], [])).toEqual(['ok'])
  })

  it('returns nothing when only listed modules registered', () => {
    expect(extraDepartureContributorModules(['people.departure.groups'], ['groups'])).toEqual([])
    expect(extraDepartureContributorModules([], ['groups'])).toEqual([])
  })
})
