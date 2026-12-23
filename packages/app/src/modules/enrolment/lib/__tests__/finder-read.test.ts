import { describe, expect, it } from '@jest/globals'
import type { PublicFinderGroup } from '../../../club_core/lib/public-finder'
import {
  clubPageFinderBlock,
  clubPageFinderGroup,
  publishedPlaceIdsOf,
  type PublicFinderReadGroup,
} from '../finder-read'

const pageGroup: PublicFinderGroup = {
  id: 'g1',
  name: 'Żaki',
  kind: 'team',
  sectionSlug: 'pilka',
  ageFrom: 6,
  ageTo: 7,
  ageCategory: 'U8',
  fitRule: { kind: 'age', ageFrom: 6, ageTo: 7 },
  series: [{ weekdays: ['TU', 'TH'], startTime: '17:00', endTime: '18:00', place: 'Orlik' }],
  fees: [{ amount: 120, currency: 'PLN', period: 'monthly' }],
  signUpPath: '/p/klub/sections/pilka/apply',
}

const readGroup: PublicFinderReadGroup = { ...pageGroup, sectionDiscipline: 'football', placeIds: ['orlik'] }

describe('publishedPlaceIdsOf (#1891)', () => {
  it('keeps only the places club_core reports as published, in series order', () => {
    expect(publishedPlaceIdsOf(['hall', 'orlik', 'pool'], new Set(['pool', 'hall']))).toEqual(['hall', 'pool'])
  })

  it('never lists an unpublished place', () => {
    expect(publishedPlaceIdsOf(['hall'], new Set())).toEqual([])
  })

  it('lists none while the club does not publish its places, or for a group without series places', () => {
    expect(publishedPlaceIdsOf(['hall'], null)).toEqual([])
    expect(publishedPlaceIdsOf(undefined, new Set(['hall']))).toEqual([])
  })
})

describe('the club page block stays unchanged (#1891)', () => {
  it('drops exactly the two contract fields of a group', () => {
    const group = clubPageFinderGroup(readGroup)
    expect(group).toEqual(pageGroup)
    expect(Object.keys(group).sort()).toEqual(Object.keys(pageGroup).sort())
    expect(group).not.toHaveProperty('sectionDiscipline')
    expect(group).not.toHaveProperty('placeIds')
  })

  it('keeps the reference date and the group order of the read, and null stays null', () => {
    const second: PublicFinderReadGroup = { ...readGroup, id: 'g2', sectionDiscipline: 'swimming', placeIds: [] }
    expect(clubPageFinderBlock({ referenceDate: '2026-09-01', groups: [second, readGroup] })).toEqual({
      referenceDate: '2026-09-01',
      groups: [{ ...pageGroup, id: 'g2' }, pageGroup],
    })
    expect(clubPageFinderBlock(null)).toBeNull()
  })
})
