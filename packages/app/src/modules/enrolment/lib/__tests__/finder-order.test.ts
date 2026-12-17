import { describe, expect, it } from '@jest/globals'
import type { PublicFinderGroup } from '../../../club_core/lib/public-finder'
import { youngestFirstGroups } from '../finder-order'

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

describe('youngestFirstGroups (#1676)', () => {
  it('orders by the youngest age of each rule, ageless groups last, then by name and id', () => {
    const team = (id: string, name: string, uFrom: number, uTo: number) =>
      group(id, {
        name,
        kind: 'team',
        sectionSlug: 'pilka',
        ageFrom: 30,
        fitRule: { kind: 'birth_years', uFrom, uTo, referenceYear: 2026, from: 2026 - uTo + 1, to: 2026 - uFrom + 1 },
      })
    const groups = [
      team('j', 'Juniorzy młodsi', 16, 17),
      team('m', 'Młodziki', 12, 13),
      group('free', { name: 'Bez limitu' }),
      team('o', 'Orliki', 10, 11),
      team('s', 'Skrzaty', 6, 7),
      team('t', 'Trampkarze starsi', 14, 15),
      team('z', 'Żaki', 8, 9),
      group('judo-b', { name: 'Judo dzieci', ageFrom: 9, ageTo: 11, fitRule: { kind: 'age', ageFrom: 9, ageTo: 11 } }),
      group('judo-a', { name: 'Judo dzieci', ageFrom: 9, ageTo: 11, fitRule: { kind: 'age', ageFrom: 9, ageTo: 11 } }),
      group('maluchy', { name: 'Maluchy', ageTo: 5, fitRule: { kind: 'age', ageFrom: null, ageTo: 5 } }),
    ]
    expect(youngestFirstGroups(groups).map((item) => item.id)).toEqual([
      'maluchy',
      's',
      'z',
      'judo-a',
      'judo-b',
      'o',
      'm',
      't',
      'j',
      'free',
    ])
  })
})
