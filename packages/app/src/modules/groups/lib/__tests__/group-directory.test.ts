import { describe, expect, it } from '@jest/globals'
import { GROUP_DIRECTORY_FIELDS, ageCategoryFacts, groupDirectoryEntry } from '../group-directory'

// #1632: `groups.directory` exposes a group's age category and each category's name and upper age bound.
const TEAM = { id: 'g1', sectionId: 's1', name: 'U12 Lions', kind: 'team' as const, isActive: true }

describe('groupDirectoryEntry', () => {
  it('carries the age category entry of a group that has one', () => {
    expect(groupDirectoryEntry({ ...TEAM, ageCategoryEntryId: 'e-u12' })).toEqual({
      ...TEAM,
      ageCategoryEntryId: 'e-u12',
    })
  })

  it('is null for a group without an age category, whether the field is null or not read', () => {
    expect(groupDirectoryEntry({ ...TEAM, ageCategoryEntryId: null }).ageCategoryEntryId).toBeNull()
    expect(groupDirectoryEntry({ ...TEAM, kind: 'class_group' })).toEqual({
      ...TEAM,
      kind: 'class_group',
      ageCategoryEntryId: null,
    })
  })

  it('selects the age category field with the existing ones', () => {
    expect(GROUP_DIRECTORY_FIELDS).toEqual(['id', 'sectionId', 'name', 'kind', 'isActive', 'ageCategoryEntryId'])
  })
})

describe('ageCategoryFacts', () => {
  it('returns each entry with the upper bound of its range', () => {
    const facts = ageCategoryFacts(
      [
        { id: 'e-u12', label: 'U12' },
        { id: 'e-senior', label: 'Senior' },
        { id: 'e-new', label: 'Masters' },
      ],
      [
        { entryId: 'e-u12', uTo: 12 },
        { entryId: 'e-senior', uTo: null },
        { entryId: 'e-other', uTo: 9 },
      ],
    )
    expect([...facts]).toEqual([
      ['e-u12', { name: 'U12', maxAge: 12 }],
      // An open range (Senior) and a category without a range have no upper bound.
      ['e-senior', { name: 'Senior', maxAge: null }],
      ['e-new', { name: 'Masters', maxAge: null }],
    ])
  })

  it('reads a range without `uTo` as open and answers an empty map for no entries', () => {
    expect(ageCategoryFacts([{ id: 'e1', label: 'U8' }], [{ entryId: 'e1' }]).get('e1')).toEqual({
      name: 'U8',
      maxAge: null,
    })
    expect(ageCategoryFacts([], [{ entryId: 'e1', uTo: 8 }]).size).toBe(0)
  })
})
