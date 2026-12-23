// Why an invitation list on the phone is empty (#1900): the counter card's and the coordinator's sheet's reason keys.
import { describe, expect, it } from '@jest/globals'
import {
  bulkEmptyReason,
  counterEmptyReason,
  familiesInSelection,
  type BulkPlanCounts,
} from '../invitation-empty-reasons'

const zero: BulkPlanCounts = {
  toInvite: 0,
  invited: 0,
  joined: 0,
  blocked: 0,
  noEmail: 0,
  noBirthDate: 0,
  belowAge: 0,
  sharedEmail: 0,
}

describe('counterEmptyReason', () => {
  it('is no families without a row or when every row counts no family', () => {
    expect(counterEmptyReason([])).toBe('no_families')
    expect(counterEmptyReason([{ families: 0 }, { families: 0 }])).toBe('no_families')
  })
  it('is null when a family counts', () => {
    expect(counterEmptyReason([{ families: 0 }, { families: 2 }])).toBeNull()
  })
})

describe('familiesInSelection', () => {
  const rows = [
    { groupId: 'g1', sectionId: 's1', families: 2 },
    { groupId: 'g2', sectionId: 's1', families: 0 },
    { groupId: 'g3', sectionId: 's2', families: 3 },
  ]
  it('is null while the rows are not known', () => {
    expect(familiesInSelection(null, {})).toBeNull()
  })
  it('adds every row without a selection', () => {
    expect(familiesInSelection(rows, {})).toBe(5)
  })
  it('narrows to one section or one group', () => {
    expect(familiesInSelection(rows, { sectionId: 's1' })).toBe(2)
    expect(familiesInSelection(rows, { groupId: 'g2' })).toBe(0)
    expect(familiesInSelection(rows, { groupId: 'g3', sectionId: 's2' })).toBe(3)
  })
})

describe('bulkEmptyReason', () => {
  it('is null when somebody can be invited', () => {
    expect(bulkEmptyReason({ ...zero, toInvite: 1 }, 0)).toBeNull()
  })
  it('is no participants when the selection counts no family', () => {
    expect(bulkEmptyReason({ ...zero, noEmail: 1 }, 0)).toBe('no_participants')
  })
  it('is needs office for each category only the club office fixes, before joined or invited', () => {
    for (const key of ['noEmail', 'noBirthDate', 'belowAge', 'sharedEmail'] as const) {
      expect(bulkEmptyReason({ ...zero, joined: 2, invited: 1, [key]: 1 }, 4)).toBe('needs_office')
    }
  })
  it('names joined, invited, or both; a blocked account counts as joined', () => {
    expect(bulkEmptyReason({ ...zero, joined: 2 }, 2)).toBe('all_joined')
    expect(bulkEmptyReason({ ...zero, blocked: 1 }, 1)).toBe('all_joined')
    expect(bulkEmptyReason({ ...zero, invited: 3 }, 3)).toBe('all_invited')
    expect(bulkEmptyReason({ ...zero, invited: 1, blocked: 1 }, null)).toBe('invited_or_joined')
  })
  it('is unknown when the plan counts nobody in a selection with families, or the rows are not known', () => {
    expect(bulkEmptyReason(zero, 3)).toBe('unknown')
    expect(bulkEmptyReason(zero, null)).toBe('unknown')
  })
})
