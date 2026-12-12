// Course fees spec phase 3 (#1491): instalments of a course fee — validation, the label of an instalment, the split of
// a late joiner's amount and of a discount, and the plan's instalment branch (J-CF04).
import { describe, expect, it } from '@jest/globals'
import type { PlanRule } from '../charge-plan'
import { planCourseCharges, type CoursePlanFee, type CoursePlanInput } from '../course-plan'
import {
  MAX_COURSE_INSTALMENTS,
  MIN_COURSE_INSTALMENTS,
  courseFeeProblem,
  courseInstalmentLabel,
  courseInstalmentOf,
  courseInstalmentsProblem,
  spreadAmount,
  spreadDiscount,
  type CourseInstalment,
} from '../payments-rules'

// Dev Academy's swimming course in three instalments (J-CF04): 450.00 zł, 15 Feb – 15 Jun 2027.
const three: CourseInstalment[] = [
  { dueOn: '2027-02-14', amount: 15000 },
  { dueOn: '2027-03-14', amount: 15000 },
  { dueOn: '2027-04-14', amount: 15000 },
]

describe('course instalment vocabulary', () => {
  it('allows 2–12 instalments and labels them course-{i}', () => {
    expect([MIN_COURSE_INSTALMENTS, MAX_COURSE_INSTALMENTS]).toEqual([2, 12])
    expect(courseInstalmentLabel(3)).toBe('course-3')
    expect(courseInstalmentOf('course-3')).toBe(3)
    expect(courseInstalmentOf('course-12')).toBe(12)
    for (const label of ['course', 'course-settlement', '2027-02', null, undefined]) {
      expect(courseInstalmentOf(label)).toBeNull()
    }
  })
})

describe('courseInstalmentsProblem', () => {
  it('accepts instalments that add up to the price with increasing dates inside the term', () => {
    expect(courseInstalmentsProblem(three, 45000, '2027-06-15')).toBeNull()
    expect(courseInstalmentsProblem(three, 45000, '2027-04-14')).toBeNull()
  })

  it('names the broken rule', () => {
    expect(courseInstalmentsProblem([three[0]], 15000, '2027-06-15')).toBe('count')
    const thirteen = Array.from({ length: 13 }, (_, index) => ({
      dueOn: `2027-03-${String(index + 10)}`,
      amount: 100,
    }))
    expect(courseInstalmentsProblem(thirteen, 1300, '2027-06-15')).toBe('count')
    expect(courseInstalmentsProblem([three[0], { ...three[1], amount: 0 }], 15000, '2027-06-15')).toBe('amount')
    expect(courseInstalmentsProblem([three[0], { ...three[1], amount: 1.5 }], 15001.5, '2027-06-15')).toBe('amount')
    expect(courseInstalmentsProblem(three, 45001, '2027-06-15')).toBe('sum')
    expect(courseInstalmentsProblem([three[1], three[0]], 30000, '2027-06-15')).toBe('order')
    expect(courseInstalmentsProblem([three[0], { ...three[1], dueOn: three[0].dueOn }], 30000, '2027-06-15')).toBe(
      'order',
    )
    expect(courseInstalmentsProblem(three, 45000, '2027-04-13')).toBe('afterTerm')
  })

  it('lets a course in instalments go without a single due date', () => {
    const course = {
      period: 'course' as const,
      groupId: 'group-swim',
      activityId: null,
      validFrom: '2027-02-15',
      validTo: '2027-06-15',
      sessionCount: 15,
      dueOn: null,
      lateJoinRule: 'pro_rata_sessions' as const,
    }
    expect(courseFeeProblem({ ...course, instalments: three })).toBeNull()
    expect(courseFeeProblem({ ...course, instalments: null })).toBe('dueOn')
  })
})

describe('spreadAmount and spreadDiscount', () => {
  it('splits in proportion, the last part taking the remainder', () => {
    expect(spreadAmount(30000, [15000])).toEqual([30000])
    expect(spreadAmount(30000, [15000, 15000])).toEqual([15000, 15000])
    expect(spreadAmount(10000, [1, 1, 1])).toEqual([3333, 3333, 3334])
    expect(spreadAmount(45000, [10000, 15000, 20000])).toEqual([10000, 15000, 20000])
  })

  it('never discounts a part below zero and keeps the whole discount', () => {
    expect(spreadDiscount(4500, [15000, 15000, 15000])).toEqual([1500, 1500, 1500])
    expect(spreadDiscount(2, [1, 1, 1])).toEqual([0, 1, 1])
    expect(spreadDiscount(3, [1, 1, 1])).toEqual([1, 1, 1])
    expect(spreadDiscount(0, [0])).toEqual([0])
  })
})

describe('planCourseCharges with instalments', () => {
  const fee: CoursePlanFee = {
    id: 'fee-swim',
    name: 'Pływanie — początkujący',
    amount: 45000,
    validFrom: '2027-02-15',
    validTo: '2027-06-15',
    dueOn: null,
    instalments: three,
    lateJoinRule: 'pro_rata_sessions',
    sessionsInTerm: 15,
  }
  const custom: PlanRule = {
    id: 'rule-relief',
    name: 'Ulga',
    kind: 'custom',
    percent: null,
    amount: 1000,
    conditions: { feePeriods: ['course'], personIds: ['zosia'] },
  }

  function input(overrides: Partial<CoursePlanInput> = {}): CoursePlanInput {
    return {
      issueDay: '2027-02-01',
      fee,
      participants: [
        { personId: 'zosia', joinedOn: '2026-09-01', sessionsLeft: 15 },
        { personId: 'kuba', joinedOn: '2027-03-15', sessionsLeft: 10 },
      ],
      birthDates: new Map([
        ['zosia', '2016-03-01'],
        ['kuba', '2017-05-01'],
      ]),
      primaryPayers: new Map([
        ['zosia', 'anna'],
        ['kuba', 'ewa'],
      ]),
      rules: [],
      existing: [],
      ...overrides,
    }
  }

  it('gives an on-time participant one charge per instalment (J-CF04 step 2)', () => {
    const plan = planCourseCharges(input({ participants: [input().participants[0]] }))
    expect(
      plan.charges.map((charge) => [charge.periodLabel, charge.amount, charge.dueDate, charge.courseBasis]),
    ).toEqual([
      ['course-1', 15000, '2027-02-14', 15],
      ['course-2', 15000, '2027-03-14', 15],
      ['course-3', 15000, '2027-04-14', 15],
    ])
  })

  it('makes an instalment already past due on a late issue due 7 days later', () => {
    const plan = planCourseCharges(input({ issueDay: '2027-02-20', participants: [input().participants[0]] }))
    expect(plan.charges.map((charge) => charge.dueDate)).toEqual(['2027-02-27', '2027-03-14', '2027-04-14'])
  })

  it('spreads a late joiner over the instalments not yet due (J-CF04 step 3)', () => {
    const plan = planCourseCharges(input({ issueDay: '2027-03-15' }))
    const kuba = plan.charges.filter((charge) => charge.personId === 'kuba')
    expect(kuba).toEqual([
      expect.objectContaining({ periodLabel: 'course-3', amount: 30000, dueDate: '2027-04-14', courseBasis: 10 }),
    ])
    // An instalment due on the issue day is not yet due.
    const onDay = planCourseCharges(input({ issueDay: '2027-03-14' })).charges.filter((c) => c.personId === 'kuba')
    expect(onDay.map((charge) => [charge.periodLabel, charge.amount])).toEqual([
      ['course-2', 15000],
      ['course-3', 15000],
    ])
  })

  it('charges a late joiner with no instalment left once, due 7 days after the issue', () => {
    const plan = planCourseCharges(
      input({ issueDay: '2027-04-20', participants: [{ personId: 'kuba', joinedOn: '2027-04-20', sessionsLeft: 5 }] }),
    )
    expect(plan.charges).toEqual([
      expect.objectContaining({ periodLabel: 'course-3', amount: 15000, dueDate: '2027-04-27' }),
    ])
  })

  it('drops an instalment that the spread leaves at zero', () => {
    const tiny: CoursePlanFee = {
      ...fee,
      amount: 3,
      instalments: [
        { dueOn: '2027-02-14', amount: 1 },
        { dueOn: '2027-03-14', amount: 1 },
        { dueOn: '2027-04-14', amount: 1 },
      ],
    }
    const plan = planCourseCharges(
      input({
        fee: tiny,
        issueDay: '2027-03-01',
        participants: [{ personId: 'kuba', joinedOn: '2027-03-01', sessionsLeft: 5 }],
      }),
    )
    expect(plan.charges.map((charge) => [charge.periodLabel, charge.amount])).toEqual([['course-3', 1]])
  })

  it('splits the course discount over the instalments and skips a person already charged', () => {
    const plan = planCourseCharges(
      input({
        rules: [custom],
        existing: [{ personId: 'kuba', payerPersonId: 'ewa', periodLabel: 'course-3' }],
      }),
    )
    expect(plan.skipped).toBe(1)
    expect(plan.charges.map((charge) => [charge.discountAmount, charge.discountRuleId])).toEqual([
      [333, 'rule-relief'],
      [333, 'rule-relief'],
      [334, 'rule-relief'],
    ])
    const small = planCourseCharges(
      input({ rules: [{ ...custom, amount: 2 }], participants: [input().participants[0]] }),
    )
    expect(small.charges.map((charge) => [charge.discountAmount, charge.discountRuleId])).toEqual([
      [0, null],
      [0, null],
      [2, 'rule-relief'],
    ])
  })
})
