import { describe, expect, it } from '@jest/globals'
import {
  RESULT_PLACE_MAX,
  RESULT_TYPES,
  RESULT_VALUE_MAX,
  duplicatePersonIds,
  normalizedResult,
  planResults,
  resultCardPeople,
  resultDraftsToItems,
  resultProblem,
  showsResults,
  visibleToMember,
} from '../competition-results'

const now = new Date('2027-07-05T10:00:00.000Z')
const started = { status: 'planned', startAt: new Date('2027-07-05T09:00:00.000Z') }

describe('resultProblem and showsResults (REQ-AD08)', () => {
  it('takes results only on a started, not cancelled competition, also once it is closed', () => {
    expect(RESULT_TYPES).toEqual(['competition'])
    expect(RESULT_PLACE_MAX).toBe(999)
    expect(RESULT_VALUE_MAX).toBe(40)
    expect(resultProblem('match', started, now)).toBe('not_applicable')
    expect(resultProblem('competition', { ...started, status: 'cancelled' }, now)).toBe('cancelled')
    expect(resultProblem('competition', { status: 'planned', startAt: new Date('2027-07-05T11:00:00Z') }, now)).toBe(
      'before_start',
    )
    expect(resultProblem('competition', started, now)).toBeNull()
    expect(resultProblem('competition', { ...started, status: 'done' }, now)).toBeNull()
    expect(resultProblem('competition', { status: 'planned', startAt: now }, now)).toBeNull()
  })

  it('shows the card only where a result may be recorded', () => {
    const occurrence = { status: 'planned', startAt: '2027-07-05T09:00:00.000Z' }
    expect(showsResults('competition', occurrence, now)).toBe(true)
    expect(showsResults('training', occurrence, now)).toBe(false)
    expect(showsResults(null, occurrence, now)).toBe(false)
    expect(showsResults(undefined, occurrence, now)).toBe(false)
  })
})

describe('normalizedResult', () => {
  it('keeps a place, a trimmed value or both, and reads an empty entry as none', () => {
    expect(normalizedResult({ place: 2, value: ' 0:41,27 ' })).toEqual({ place: 2, value: '0:41,27' })
    expect(normalizedResult({ place: 3 })).toEqual({ place: 3, value: null })
    expect(normalizedResult({ value: '12 m', place: null })).toEqual({ place: null, value: '12 m' })
    expect(normalizedResult({ place: null, value: '   ' })).toBeNull()
    expect(normalizedResult({})).toBeNull()
  })
})

describe('planResults', () => {
  const stored = [
    { id: 'r-a', personId: 'a', place: 1, value: null },
    { id: 'r-b', personId: 'b', place: 2, value: '0:44' },
    { id: 'r-c', personId: 'c', place: null, value: '0:50' },
  ]

  it('creates, updates only what changed and removes what the save leaves out', () => {
    expect(
      planResults(stored, [
        { personId: 'a', place: 1, value: null },
        { personId: 'b', place: 2, value: '0:43' },
        { personId: 'd', place: 4, value: null },
      ]),
    ).toEqual({
      create: [{ personId: 'd', place: 4, value: null }],
      update: [{ id: 'r-b', personId: 'b', place: 2, value: '0:43' }],
      remove: ['r-c'],
    })
  })

  it('clears every result for an empty save', () => {
    expect(planResults(stored, [])).toEqual({ create: [], update: [], remove: ['r-a', 'r-b', 'r-c'] })
    expect(planResults([], [])).toEqual({ create: [], update: [], remove: [] })
  })

  it('updates a row whose place changed while its value stayed', () => {
    expect(planResults(stored, [{ personId: 'c', place: 5, value: '0:50' }]).update).toEqual([
      { id: 'r-c', personId: 'c', place: 5, value: '0:50' },
    ])
  })
})

describe('duplicatePersonIds and visibleToMember (REQ-AD09)', () => {
  it('names the persons a save lists twice', () => {
    expect(duplicatePersonIds([{ personId: 'a' }, { personId: 'b' }, { personId: 'a' }, { personId: 'a' }])).toEqual([
      'a',
    ])
    expect(duplicatePersonIds([{ personId: 'a' }])).toEqual([])
  })

  it('keeps only the rows of the member and the wards', () => {
    const rows = [{ personId: 'own' }, { personId: 'ward' }, { personId: 'other-child' }]
    expect(visibleToMember(rows, ['own', 'ward'])).toEqual([{ personId: 'own' }, { personId: 'ward' }])
    expect(visibleToMember(rows, [])).toEqual([])
  })
})

describe('resultCardPeople', () => {
  it('lists the attendance list in order, greys the absent ones, and adds stored results of people not on it', () => {
    expect(
      resultCardPeople(
        [
          { personId: 'a', name: 'Anna K.', actual: 'present' },
          { personId: 'b', name: 'Jan N.', actual: 'absent' },
          { personId: 'c', name: 'Ola P.', actual: 'absent' },
          { personId: 'd', name: 'Ewa W.', actual: null },
        ],
        [
          { personId: 'a', personName: 'Anna K.', place: 2, value: '0:41,27' },
          { personId: 'c', personName: 'Ola P.', place: null, value: '0:55' },
          { personId: 'x', personName: null, place: 7, value: null },
          { personId: 'y', personName: 'Igor Z.', place: 8, value: null },
        ],
      ),
    ).toEqual([
      { personId: 'a', name: 'Anna K.', editable: true, place: 2, value: '0:41,27' },
      { personId: 'b', name: 'Jan N.', editable: false, place: null, value: null },
      { personId: 'c', name: 'Ola P.', editable: true, place: null, value: '0:55' },
      { personId: 'd', name: 'Ewa W.', editable: true, place: null, value: null },
      { personId: 'x', name: '', editable: true, place: 7, value: null },
      { personId: 'y', name: 'Igor Z.', editable: true, place: 8, value: null },
    ])
  })
})

describe('resultDraftsToItems', () => {
  it('sends filled rows, skips empty ones and reports a wrong place or a long value', () => {
    expect(
      resultDraftsToItems([
        { personId: 'a', place: ' 2 ', value: ' 0:41,27 ' },
        { personId: 'b', place: '', value: '' },
        { personId: 'c', place: '', value: '0:44' },
        { personId: 'd', place: '5', value: '' },
      ]),
    ).toEqual({
      items: [
        { personId: 'a', place: 2, value: '0:41,27' },
        { personId: 'c', place: null, value: '0:44' },
        { personId: 'd', place: 5, value: null },
      ],
      problems: [],
    })
    const long = 'x'.repeat(RESULT_VALUE_MAX + 1)
    expect(
      resultDraftsToItems([
        { personId: 'a', place: '0', value: '' },
        { personId: 'b', place: '1000', value: '' },
        { personId: 'c', place: 'abc', value: long },
      ]).problems,
    ).toEqual([
      { personId: 'a', field: 'place', problem: 'place_invalid' },
      { personId: 'b', field: 'place', problem: 'place_invalid' },
      { personId: 'c', field: 'place', problem: 'place_invalid' },
      { personId: 'c', field: 'value', problem: 'value_long' },
    ])
  })
})
