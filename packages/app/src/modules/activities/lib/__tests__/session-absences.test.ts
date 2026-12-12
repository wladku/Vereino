// The absent children named in "Running the session" (#1469): which rows are named and when the list is read.
import { describe, expect, it } from '@jest/globals'
import { absentCount, namedAbsences, type AbsenceRowInput } from '../session-absences'

function row(overrides: Partial<AbsenceRowInput>): AbsenceRowInput {
  return {
    personId: 'p',
    firstName: 'Julia',
    lastName: 'Kowalska',
    onRoster: true,
    expectation: 'expected',
    ...overrides,
  }
}

describe('absentCount', () => {
  it('counts the absent under absence_only and the declined under confirm', () => {
    expect(absentCount({ kind: 'absence_only', absent: 2, declined: 5 })).toBe(2)
    expect(absentCount({ kind: 'confirm', absent: 5, declined: 1 })).toBe(1)
  })
})

describe('namedAbsences', () => {
  it('names the absent and declined participants with the notice category, in order', () => {
    const rows = [
      row({ personId: 'a', expectation: 'absent', absenceNotice: { category: 'illness' } }),
      row({ personId: 'b', expectation: 'expected' }),
      row({ personId: 'c', firstName: 'Tymon', lastName: 'Wiśniewski', expectation: 'declined' }),
      row({ personId: 'd', expectation: 'confirmed' }),
      row({ personId: 'e', expectation: 'unanswered' }),
    ]
    expect(namedAbsences(rows, '—')).toEqual([
      { personId: 'a', name: 'Julia Kowalska', category: 'illness' },
      { personId: 'c', name: 'Tymon Wiśniewski', category: null },
    ])
  })

  it('leaves out a guest, keeps a notice without a category and falls back for a row without a name', () => {
    const rows = [
      row({ personId: 'guest', expectation: 'absent', onRoster: false }),
      row({ personId: 'n', expectation: 'absent', absenceNotice: { category: null } }),
      row({ personId: 'x', firstName: null, lastName: null, expectation: 'absent', absenceNotice: null }),
      row({ personId: 'y', firstName: 'Ola', lastName: null, expectation: 'absent' }),
    ]
    expect(namedAbsences(rows, '—')).toEqual([
      { personId: 'n', name: 'Julia Kowalska', category: null },
      { personId: 'x', name: '—', category: null },
      { personId: 'y', name: 'Ola', category: null },
    ])
  })
})
