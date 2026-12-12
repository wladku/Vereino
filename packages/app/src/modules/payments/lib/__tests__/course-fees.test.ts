import { describe, expect, it } from '@jest/globals'
import type { PlanRule } from '../charge-plan'
import { planCourseCharges, type CoursePlanFee, type CoursePlanInput } from '../course-plan'
import {
  COURSE_PERIOD_LABEL,
  LATE_COURSE_DUE_DAYS,
  LATE_JOIN_RULES,
  MAX_COURSE_SESSIONS,
  courseAmount,
  courseDueDate,
  courseDueDay,
  courseFeeProblem,
  defaultCourseDueOn,
  isCoursePeriodLabel,
  periodLabelOf,
  type CourseFeeFields,
} from '../payments-rules'

// Dev Academy's swimming course (course fees spec TLDR): 15 sessions, 450.00 zł, 2027-02-15 – 2027-06-15.
const swim: CourseFeeFields = {
  period: 'course',
  groupId: 'group-swim',
  activityId: null,
  validFrom: '2027-02-15',
  validTo: '2027-06-15',
  sessionCount: 15,
  dueOn: '2027-02-14',
  lateJoinRule: 'pro_rata_sessions',
}

describe('course vocabulary', () => {
  it('declares the course label, the late-join rules and the due-day offset', () => {
    expect(COURSE_PERIOD_LABEL).toBe('course')
    expect(LATE_JOIN_RULES).toEqual(['pro_rata_sessions', 'full'])
    expect(LATE_COURSE_DUE_DAYS).toBe(7)
    expect(periodLabelOf('course', '2027-02')).toBe('2027-02')
  })

  it('recognizes the course labels of every phase', () => {
    for (const label of ['course', 'course-1', 'course-12', 'course-settlement']) {
      expect(isCoursePeriodLabel(label)).toBe(true)
    }
    for (const label of ['2027-02', 'one_off', 'courses', 'course-', 'course-x', null, undefined]) {
      expect(isCoursePeriodLabel(label)).toBe(false)
    }
  })
})

describe('courseFeeProblem', () => {
  it('accepts a complete course and never checks another period', () => {
    expect(courseFeeProblem(swim)).toBeNull()
    expect(courseFeeProblem({ ...swim, lateJoinRule: 'full', dueOn: swim.validTo })).toBeNull()
    expect(
      courseFeeProblem({
        ...swim,
        period: 'monthly',
        groupId: null,
        activityId: 'a',
        validTo: null,
        sessionCount: null,
        dueOn: null,
        lateJoinRule: null,
      }),
    ).toBeNull()
  })

  it('names the field a course is refused on', () => {
    expect(courseFeeProblem({ ...swim, activityId: 'activity' })).toBe('groupId')
    expect(courseFeeProblem({ ...swim, groupId: null })).toBe('groupId')
    expect(courseFeeProblem({ ...swim, validTo: null })).toBe('validTo')
    expect(courseFeeProblem({ ...swim, sessionCount: null })).toBe('sessionCount')
    expect(courseFeeProblem({ ...swim, sessionCount: 0 })).toBe('sessionCount')
    expect(courseFeeProblem({ ...swim, sessionCount: 1.5 })).toBe('sessionCount')
    expect(courseFeeProblem({ ...swim, sessionCount: MAX_COURSE_SESSIONS + 1 })).toBe('sessionCount')
    expect(courseFeeProblem({ ...swim, dueOn: null })).toBe('dueOn')
    expect(courseFeeProblem({ ...swim, dueOn: '2027-06-16' })).toBe('dueOn')
    expect(courseFeeProblem({ ...swim, lateJoinRule: null })).toBe('lateJoinRule')
  })
})

describe('course dates', () => {
  it('defaults the due date to the day before the term and stores its day clamped to 1–28', () => {
    expect(defaultCourseDueOn('2027-02-15')).toBe('2027-02-14')
    expect(defaultCourseDueOn('2027-03-01')).toBe('2027-02-28')
    expect(courseDueDay('2027-02-14')).toBe(14)
    expect(courseDueDay('2027-01-31')).toBe(28)
  })

  it('keeps the fee due date until it passes, then gives 7 days from the issue', () => {
    expect(courseDueDate('2027-02-14', '2027-01-10')).toBe('2027-02-14')
    expect(courseDueDate('2027-02-14', '2027-02-14')).toBe('2027-02-14')
    expect(courseDueDate('2027-02-14', '2027-03-15')).toBe('2027-03-22')
  })
})

describe('courseAmount', () => {
  const base = { price: 45000, termStart: '2027-02-15', sessionsInTerm: 15, rule: 'pro_rata_sessions' as const }

  it('charges the full price to a participant on the roster at the term start', () => {
    expect(courseAmount({ ...base, joinedOn: '2026-09-01', sessionsLeft: 15 })).toEqual({ amount: 45000, basis: 15 })
    expect(courseAmount({ ...base, joinedOn: '2027-02-15', sessionsLeft: 15 })).toEqual({ amount: 45000, basis: 15 })
    // A term without planned sessions still charges on-time participants in full.
    expect(courseAmount({ ...base, sessionsInTerm: 0, joinedOn: '2027-01-01', sessionsLeft: 0 })).toEqual({
      amount: 45000,
      basis: 0,
    })
  })

  it('charges a late joiner pro rata by the sessions left, rounded half up', () => {
    expect(courseAmount({ ...base, joinedOn: '2027-03-15', sessionsLeft: 10 })).toEqual({ amount: 30000, basis: 10 })
    // 1000 × 1 / 3 = 333.33… → 333; 1000 × 2 / 3 = 666.66… → 667; 5 × 1 / 2 = 2.5 → 3.
    expect(courseAmount({ ...base, price: 1000, sessionsInTerm: 3, joinedOn: '2027-03-01', sessionsLeft: 1 })).toEqual({
      amount: 333,
      basis: 1,
    })
    expect(courseAmount({ ...base, price: 1000, sessionsInTerm: 3, joinedOn: '2027-03-01', sessionsLeft: 2 })).toEqual({
      amount: 667,
      basis: 2,
    })
    expect(courseAmount({ ...base, price: 5, sessionsInTerm: 2, joinedOn: '2027-03-01', sessionsLeft: 1 })).toEqual({
      amount: 3,
      basis: 1,
    })
  })

  it('never goes above the price, charges in full under `full`, and nothing with no session left', () => {
    expect(courseAmount({ ...base, joinedOn: '2027-02-16', sessionsLeft: 15 })).toEqual({ amount: 45000, basis: 15 })
    expect(courseAmount({ ...base, joinedOn: '2027-02-16', sessionsLeft: 16 })).toEqual({ amount: 45000, basis: 16 })
    expect(courseAmount({ ...base, rule: 'full', joinedOn: '2027-03-15', sessionsLeft: 10 })).toEqual({
      amount: 45000,
      basis: 10,
    })
    expect(courseAmount({ ...base, joinedOn: '2027-06-14', sessionsLeft: 0 })).toBeNull()
    expect(courseAmount({ ...base, rule: 'full', joinedOn: '2027-06-14', sessionsLeft: 0 })).toBeNull()
  })
})

describe('planCourseCharges', () => {
  const fee: CoursePlanFee = {
    id: 'fee-swim',
    name: 'Pływanie — początkujący',
    amount: 45000,
    validFrom: '2027-02-15',
    validTo: '2027-06-15',
    dueOn: '2027-02-14',
    instalments: null,
    lateJoinRule: 'pro_rata_sessions',
    sessionsInTerm: 15,
  }
  const sibling: PlanRule = {
    id: 'rule-sibling',
    name: 'Rodzeństwo',
    kind: 'sibling',
    percent: 10,
    amount: null,
    conditions: { feePeriods: ['monthly', 'course'], fullRate: 'oldest' },
  }
  const monthlyOnly: PlanRule = { ...sibling, id: 'rule-monthly', conditions: { feePeriods: ['monthly'] } }

  function input(overrides: Partial<CoursePlanInput> = {}): CoursePlanInput {
    return {
      issueDay: '2027-02-01',
      fee,
      // Zosia (older) and Ola (younger) are wards of Anna; Adam is an adult paying for himself; Minor has no payer.
      participants: [
        { personId: 'zosia', joinedOn: '2026-09-01', sessionsLeft: 15 },
        { personId: 'ola', joinedOn: '2026-09-01', sessionsLeft: 15 },
        { personId: 'zosia', joinedOn: '2026-09-01', sessionsLeft: 15 },
        { personId: 'adam', joinedOn: '2027-01-10', sessionsLeft: 15 },
        { personId: 'minor', joinedOn: '2027-01-10', sessionsLeft: 15 },
      ],
      birthDates: new Map([
        ['zosia', '2016-03-01'],
        ['ola', '2018-06-01'],
        ['adam', '1990-01-01'],
        ['minor', null],
      ]),
      primaryPayers: new Map([
        ['zosia', 'anna'],
        ['ola', 'anna'],
      ]),
      rules: [],
      existing: [],
      ...overrides,
    }
  }

  it('gives every participant one course charge due on the fee date', () => {
    const plan = planCourseCharges(input())
    expect(plan.skipped).toBe(0)
    expect(plan.payerMissing).toBe(1)
    expect(plan.charges).toEqual([
      expect.objectContaining({ personId: 'zosia', payerPersonId: 'anna', amount: 45000, courseBasis: 15 }),
      expect.objectContaining({ personId: 'ola', payerPersonId: 'anna', amount: 45000 }),
      expect.objectContaining({ personId: 'adam', payerPersonId: 'adam', payerMissing: false }),
      expect.objectContaining({ personId: 'minor', payerPersonId: null, payerMissing: true }),
    ])
    for (const charge of plan.charges) {
      expect(charge).toMatchObject({
        periodLabel: 'course',
        description: 'Pływanie — początkujący',
        dueDate: '2027-02-14',
        discountAmount: 0,
        discountRuleId: null,
      })
    }
  })

  it('skips the participants already charged, so a second issue creates nothing', () => {
    const first = planCourseCharges(input())
    const existing = first.charges.map((charge) => ({
      personId: charge.personId,
      payerPersonId: charge.payerPersonId,
      periodLabel: charge.periodLabel,
    }))
    const second = planCourseCharges(input({ existing }))
    expect(second).toEqual({ charges: [], skipped: 4, payerMissing: 0 })
  })

  it('charges a late joiner pro rata, due 7 days after the issue, and skips one with no session left', () => {
    const plan = planCourseCharges(
      input({
        issueDay: '2027-03-15',
        participants: [
          { personId: 'kuba', joinedOn: '2027-03-15', sessionsLeft: 10 },
          { personId: 'late', joinedOn: '2027-06-15', sessionsLeft: 0 },
        ],
        primaryPayers: new Map([
          ['kuba', 'anna'],
          ['late', 'anna'],
        ]),
      }),
    )
    expect(plan.charges).toEqual([
      expect.objectContaining({ personId: 'kuba', amount: 30000, courseBasis: 10, dueDate: '2027-03-22' }),
    ])
    expect(plan.skipped).toBe(0)
  })

  it('discounts siblings only under a rule that lists `course`, ranked with the existing charges', () => {
    expect(
      planCourseCharges(input({ rules: [monthlyOnly] })).charges.every((charge) => charge.discountAmount === 0),
    ).toBe(true)
    const plan = planCourseCharges(input({ rules: [sibling] }))
    expect(plan.charges.find((charge) => charge.personId === 'zosia')).toMatchObject({ discountAmount: 0 })
    expect(plan.charges.find((charge) => charge.personId === 'ola')).toMatchObject({
      discountAmount: 4500,
      discountRuleId: 'rule-sibling',
    })
    // Ola joins later: ranked against Zosia's existing charge, she is the discounted younger child.
    const later = planCourseCharges(
      input({
        rules: [sibling],
        participants: [{ personId: 'ola', joinedOn: '2026-09-01', sessionsLeft: 15 }],
        existing: [{ personId: 'zosia', payerPersonId: 'anna', periodLabel: 'course' }],
      }),
    )
    expect(later.charges).toEqual([expect.objectContaining({ personId: 'ola', discountAmount: 4500 })])
    expect(later.skipped).toBe(0)
  })
})
