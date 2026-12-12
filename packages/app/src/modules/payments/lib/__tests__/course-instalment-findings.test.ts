// #1512: the fee form shows each problem of a course's instalments at the instalment that has it — the findings, and
// where the server's 422 `problem` lands.
import { describe, expect, it } from '@jest/globals'
import {
  courseInstalmentFindings,
  courseInstalmentsProblemOf,
  findingsForProblem,
  type TypedInstalment,
} from '../course-instalment-findings'

// 450.00 zł in three instalments, course term ending 19 Apr 2027.
const three: TypedInstalment[] = [
  { dueOn: '2027-01-10', amount: 15000 },
  { dueOn: '2027-02-10', amount: 15000 },
  { dueOn: '2027-03-10', amount: 15000 },
]
const TERM_END = '2027-04-19'

describe('courseInstalmentFindings', () => {
  it('finds nothing in a valid plan', () => {
    expect(courseInstalmentFindings(three, 45000, TERM_END)).toEqual([])
  })

  it('places a due date after the term at that instalment', () => {
    const late = [...three.slice(0, 2), { dueOn: '2027-04-26', amount: 15000 }]
    expect(courseInstalmentFindings(late, 45000, TERM_END)).toEqual([{ kind: 'afterTerm', index: 2 }])
  })

  it('does not check the term while its end is not given', () => {
    const late = [...three.slice(0, 2), { dueOn: '2027-04-26', amount: 15000 }]
    expect(courseInstalmentFindings(late, 45000, null)).toEqual([])
  })

  it('reports a sum that is not the price with the instalments total', () => {
    expect(courseInstalmentFindings(three, 50000, TERM_END)).toEqual([{ kind: 'sum', total: 45000 }])
  })

  it('skips the sum while the price is unknown or not above zero', () => {
    expect(courseInstalmentFindings(three, null, TERM_END)).toEqual([])
    expect(courseInstalmentFindings(three, 0, TERM_END)).toEqual([])
  })

  it('flags a missing due date and an unreadable or zero amount at their rows, without a sum', () => {
    const rows = [
      { dueOn: '', amount: 15000 },
      { dueOn: '2027-02-10', amount: Number.NaN },
      { dueOn: '2027-03-10', amount: 0 },
    ]
    expect(courseInstalmentFindings(rows, 45000, TERM_END)).toEqual([
      { kind: 'dueOn', index: 0 },
      { kind: 'amount', index: 1 },
      { kind: 'amount', index: 2 },
    ])
  })

  it('flags a fractional amount', () => {
    const rows = [three[0], { dueOn: '2027-02-10', amount: 15000.5 }]
    expect(courseInstalmentFindings(rows, 30000, TERM_END)).toEqual([{ kind: 'amount', index: 1 }])
  })

  it('flags a due date not after the one before, at the later instalment', () => {
    const rows = [three[0], { dueOn: '2027-01-10', amount: 15000 }, three[2]]
    expect(courseInstalmentFindings(rows, 45000, TERM_END)).toEqual([{ kind: 'order', index: 1 }])
  })

  it('does not compare with an instalment that has no due date yet', () => {
    const rows = [{ dueOn: '', amount: 15000 }, three[1], three[2]]
    expect(courseInstalmentFindings(rows, 45000, TERM_END)).toEqual([{ kind: 'dueOn', index: 0 }])
  })

  it('reports too few or too many instalments first', () => {
    expect(courseInstalmentFindings([three[0]], 15000, TERM_END)).toEqual([{ kind: 'count' }])
    const thirteen = Array.from({ length: 13 }, (_, index) => ({
      dueOn: `2027-01-${String(index + 10)}`,
      amount: 100,
    }))
    expect(courseInstalmentFindings(thirteen, 1300, TERM_END)).toEqual([{ kind: 'count' }])
  })
})

describe('courseInstalmentsProblemOf', () => {
  it('reads the problems the server sends and nothing else', () => {
    for (const problem of ['count', 'amount', 'sum', 'order', 'afterTerm']) {
      expect(courseInstalmentsProblemOf(problem)).toBe(problem)
    }
    expect(courseInstalmentsProblemOf('dueOn')).toBeNull()
    expect(courseInstalmentsProblemOf(undefined)).toBeNull()
    expect(courseInstalmentsProblemOf(3)).toBeNull()
  })
})

describe('findingsForProblem', () => {
  it('keeps the form findings of the kind the server names', () => {
    const findings = [
      { kind: 'dueOn' as const, index: 0 },
      { kind: 'afterTerm' as const, index: 2 },
    ]
    expect(findingsForProblem(findings, 'afterTerm')).toEqual([{ kind: 'afterTerm', index: 2 }])
  })

  it('falls back to the bare kind when the form sees no such problem', () => {
    expect(findingsForProblem([], 'order')).toEqual([{ kind: 'order' }])
  })
})
