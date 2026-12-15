import { describe, expect, it } from '@jest/globals'
import {
  GROUP_PERSPECTIVES,
  categoryOrLevel,
  groupListQuery,
  hasGroupFilters,
  parseGroupListState,
  perspectiveOf,
  medicalsToRenewByGroup,
  summarizeRosters,
  withPerspective,
} from '../group-list'

const SECTION = '7f0c2d4e-1b2a-4c3d-8e9f-0a1b2c3d4e5f'
const SEASON = '0d9c8b7a-6f5e-4d3c-9b2a-1f0e9d8c7b6a'
const CATEGORY = '5a4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d'

describe('parseGroupListState', () => {
  it('reads every filter of a groups URL', () => {
    const query = new URLSearchParams(
      `kind=class_group&sectionId=${SECTION}&seasonId=${SEASON}&ageCategoryEntryId=${CATEGORY}&levelEntryId=${CATEGORY}&isActive=false&isPublic=true&search=%20Basen%20`,
    )
    expect(parseGroupListState(query)).toEqual({
      kind: 'class_group',
      sectionId: SECTION,
      seasonId: SEASON,
      ageCategoryEntryId: CATEGORY,
      levelEntryId: CATEGORY,
      isActive: 'false',
      isPublic: 'true',
      search: 'Basen',
    })
    expect(parseGroupListState(new URLSearchParams('kind=team&isActive=true'))).toEqual({
      kind: 'team',
      isActive: 'true',
    })
  })

  it('drops unknown kinds and statuses, blank and over-long values', () => {
    const query = new URLSearchParams(`kind=club&isActive=yes&isPublic=1&sectionId=%20%20&search=${'x'.repeat(201)}`)
    expect(parseGroupListState(query)).toEqual({})
    expect(parseGroupListState(new URLSearchParams(''))).toEqual({})
  })
})

describe('groupListQuery', () => {
  it('writes the set filters in a stable order and nothing for an empty state', () => {
    expect(groupListQuery({ search: 'Orliki', isActive: 'true', kind: 'team', sectionId: SECTION })).toBe(
      `kind=team&sectionId=${SECTION}&isActive=true&search=Orliki`,
    )
    expect(groupListQuery({ seasonId: SEASON })).toBe(`seasonId=${SEASON}`)
    expect(groupListQuery({ search: 'Basen', isPublic: 'false', isActive: 'true' })).toBe(
      'isActive=true&isPublic=false&search=Basen',
    )
    expect(groupListQuery({ isActive: 'true', ageCategoryEntryId: CATEGORY, kind: 'team' })).toBe(
      `kind=team&ageCategoryEntryId=${CATEGORY}&isActive=true`,
    )
    expect(groupListQuery({})).toBe('')
  })

  it('round-trips through parseGroupListState', () => {
    const state = { kind: 'class_group', sectionId: SECTION, seasonId: SEASON, isActive: 'false', search: 'Ż' } as const
    expect(parseGroupListState(new URLSearchParams(groupListQuery(state)))).toEqual(state)
  })
})

describe('perspectives', () => {
  it('offers All and one perspective per kind', () => {
    expect(GROUP_PERSPECTIVES).toEqual(['all', 'team', 'class_group'])
  })

  it('shows the kind as the perspective, All without one', () => {
    expect(perspectiveOf({ kind: 'team' })).toBe('team')
    expect(perspectiveOf({ sectionId: SECTION })).toBe('all')
  })

  it('switches the kind and keeps the other filters', () => {
    expect(withPerspective({ kind: 'team', sectionId: SECTION }, 'class_group')).toEqual({
      kind: 'class_group',
      sectionId: SECTION,
    })
    expect(withPerspective({ kind: 'team', sectionId: SECTION }, 'all')).toEqual({ sectionId: SECTION })
  })
})

describe('hasGroupFilters', () => {
  it('is true when any filter or the search is set', () => {
    expect(hasGroupFilters({})).toBe(false)
    expect(hasGroupFilters({ kind: 'team' })).toBe(true)
    expect(hasGroupFilters({ search: 'Basen' })).toBe(true)
    expect(hasGroupFilters({ isActive: 'false' })).toBe(true)
    expect(hasGroupFilters({ isPublic: 'true' })).toBe(true)
    expect(hasGroupFilters({ ageCategoryEntryId: CATEGORY })).toBe(true)
  })
})

describe('categoryOrLevel', () => {
  it("shows a team's age category, else the level, else nothing", () => {
    expect(categoryOrLevel({ ageCategoryName: 'Orlik (U10–U11)', levelLabel: 'zaawansowani' })).toBe('Orlik (U10–U11)')
    expect(categoryOrLevel({ ageCategoryName: null, levelLabel: 'początkujący' })).toBe('początkujący')
    expect(categoryOrLevel({ ageCategoryName: '', levelLabel: '' })).toBeNull()
    expect(categoryOrLevel({})).toBeNull()
  })

  it('joins the age category and the level entry, which wins over the free-text label (#1502)', () => {
    expect(categoryOrLevel({ ageCategoryName: 'Dzieci 9–10', levelName: 'Początkujący', levelLabel: 'x' })).toBe(
      'Dzieci 9–10 · Początkujący',
    )
    expect(categoryOrLevel({ ageCategoryName: null, levelName: 'Zaawansowany', levelLabel: 'x' })).toBe('Zaawansowany')
  })
})

describe('summarizeRosters', () => {
  it('counts distinct participants and lists each coaching person once, coaches before assistants', () => {
    const summaries = summarizeRosters(
      ['g1', 'g2'],
      [
        { groupId: 'g1', personId: 'assistant-1', role: 'assistant' },
        { groupId: 'g1', personId: 'p1', role: 'participant' },
        { groupId: 'g1', personId: 'coach-1', role: 'coach' },
        { groupId: 'g1', personId: 'p2', role: 'participant' },
        { groupId: 'g1', personId: 'p1', role: 'participant' },
        { groupId: 'g1', personId: 'coach-2', role: 'coach' },
        // A person who both coaches and assists is listed once, as a coach.
        { groupId: 'g1', personId: 'both', role: 'assistant' },
        { groupId: 'g1', personId: 'both', role: 'coach' },
        { groupId: 'g1', personId: 'coach-1', role: 'assistant' },
        // A coach who also takes part counts as a participant too.
        { groupId: 'g1', personId: 'coach-1', role: 'participant' },
        { groupId: 'other', personId: 'p9', role: 'participant' },
      ],
    )
    expect(summaries.get('g1')).toEqual({
      coachIds: ['coach-1', 'coach-2', 'both', 'assistant-1'],
      participantCount: 3,
      participantIds: ['p1', 'p2', 'coach-1'],
    })
    expect(summaries.get('g2')).toEqual({ coachIds: [], participantCount: 0, participantIds: [] })
    expect(summaries.has('other')).toBe(false)
  })

  it('returns an empty map for no groups', () => {
    expect(summarizeRosters([], [{ groupId: 'g1', personId: 'p1', role: 'participant' }]).size).toBe(0)
  })
})

describe('medicalsToRenewByGroup', () => {
  it('counts the red and orange participants of each group once, ignoring unknown and green ones', () => {
    const counts = medicalsToRenewByGroup(
      new Map([
        ['g1', ['expired-1', 'expired-2', 'expiring', 'valid', 'outside-scope', 'expired-1']],
        ['g2', ['valid']],
        ['g3', []],
      ]),
      [
        { personId: 'expired-1', status: 'red' },
        { personId: 'expired-2', status: 'red' },
        { personId: 'expiring', status: 'orange' },
        { personId: 'valid', status: 'green' },
      ],
    )
    expect(counts).toEqual(
      new Map([
        ['g1', 3],
        ['g2', 0],
        ['g3', 0],
      ]),
    )
  })
})
