// Course fees spec phase 4 (#1492, REQ-CF09): leaving mid-course — the leave day, when a leave gets a proposal, the
// settlement Vereino proposes (J-CF05) and the checks of the treasurer's decision.
import { describe, expect, it } from '@jest/globals'
import {
  COURSE_LEAVE_RULES,
  COURSE_LEAVE_STATUSES,
  COURSE_SETTLEMENT_LABEL,
  courseLeaveApplies,
  courseLeaveChanged,
  courseLeaveConfirmRefusal,
  COURSE_LEAVE_HISTORY_FROM,
  courseJoinDay,
  courseLeaveDay,
  courseLeaveProposal,
  overlapsTerm,
  courseLeaveRefundOutstanding,
  courseLeaveRefundable,
  type LeaveCharge,
} from '../course-leave'

const term = { validFrom: '2027-02-15', validTo: '2027-06-15' }

// Zosia (J-CF05): 450.00 zł in three instalments on a basis of 15 sessions; instalments 1 and 2 paid.
const zosia: LeaveCharge[] = [
  { id: 'z1', periodLabel: 'course-1', amount: 15000, discountAmount: 0, status: 'paid', paid: 15000, courseBasis: 15 },
  { id: 'z2', periodLabel: 'course-2', amount: 15000, discountAmount: 0, status: 'paid', paid: 15000, courseBasis: 15 },
  { id: 'z3', periodLabel: 'course-3', amount: 15000, discountAmount: 0, status: 'open', paid: 0, courseBasis: 15 },
]

// Kuba (J-CF05 step 4): a late joiner charged 300.00 zł on a basis of 10 sessions, nothing paid.
const kuba: LeaveCharge[] = [
  { id: 'k1', periodLabel: 'course', amount: 30000, discountAmount: 0, status: 'open', paid: 0, courseBasis: 10 },
]

describe('course leave constants', () => {
  it('lists the rules, the statuses and the settlement label', () => {
    expect(COURSE_LEAVE_RULES).toEqual(['none', 'unused_sessions'])
    expect(COURSE_LEAVE_STATUSES).toEqual(['proposed', 'confirmed', 'waived', 'superseded'])
    expect(COURSE_SETTLEMENT_LABEL).toBe('course-settlement')
  })
})

describe('courseLeaveDay', () => {
  it('is the last end of the memberships when every one ended before the term end', () => {
    expect(
      courseLeaveDay(
        [
          { validFrom: '2027-02-15', validTo: '2027-03-01' },
          { validFrom: '2027-03-10', validTo: '2027-04-01' },
        ],
        term,
      ),
    ).toBe('2027-04-01')
  })

  it('is null for an open-ended membership, an end on or after the term end, or no membership', () => {
    expect(courseLeaveDay([{ validFrom: '2027-02-15', validTo: null }], term)).toBeNull()
    expect(courseLeaveDay([{ validFrom: '2027-02-15', validTo: '2027-06-15' }], term)).toBeNull()
    expect(courseLeaveDay([], term)).toBeNull()
  })
})

describe('a leave before the term starts (#1492 manual QA, blocking 1)', () => {
  // Gosia: a younger sibling charged 3 × 135.00 zł, instalment 1 paid; her membership ended on 2027-02-05, before the
  // term start — read from the club's history, not only from the memberships overlapping the term.
  const gosia: LeaveCharge[] = [
    {
      id: 'g1',
      periodLabel: 'course-1',
      amount: 13500,
      discountAmount: 0,
      status: 'paid',
      paid: 13500,
      courseBasis: 15,
    },
    { id: 'g2', periodLabel: 'course-2', amount: 13500, discountAmount: 0, status: 'open', paid: 0, courseBasis: 15 },
    { id: 'g3', periodLabel: 'course-3', amount: 13500, discountAmount: 0, status: 'open', paid: 0, courseBasis: 15 },
  ]
  const before = [{ validFrom: '2026-09-01', validTo: '2027-02-05' }]

  it('reads the history from a fixed early day', () => {
    expect(COURSE_LEAVE_HISTORY_FROM).toBe('1900-01-01')
  })

  it('finds the leave day of a membership that ended before the term start', () => {
    expect(courseLeaveDay(before, term)).toBe('2027-02-05')
    expect(courseLeaveApplies('none', '2027-02-05', term.validFrom)).toBe(true)
    expect(courseLeaveApplies('unused_sessions', '2027-02-05', term.validFrom)).toBe(true)
  })

  it('is no leave when a later membership is open or reaches the term end', () => {
    expect(courseLeaveDay([...before, { validFrom: '2027-02-20', validTo: null }], term)).toBeNull()
  })

  it('proposes owed 0, a refund of what was paid and the unpaid charges cancelled under unused_sessions', () => {
    expect(courseLeaveProposal({ charges: gosia, usedSessions: 0, beforeTerm: true, rule: 'unused_sessions' })).toEqual(
      {
        usedSessions: 0,
        basisSessions: 15,
        chargedAmount: 40500,
        paidAmount: 13500,
        owedAmount: 0,
        refundAmount: 13500,
        settlementAmount: 0,
        cancelChargeIds: ['g2', 'g3'],
      },
    )
  })

  it('proposes owed = paid, no refund and the unpaid charges cancelled under none', () => {
    expect(courseLeaveProposal({ charges: gosia, usedSessions: 0, beforeTerm: true, rule: 'none' })).toMatchObject({
      owedAmount: 13500,
      refundAmount: 0,
      settlementAmount: 0,
      cancelChargeIds: ['g2', 'g3'],
    })
  })
})

describe('overlapsTerm and courseJoinDay', () => {
  it('tells whether a membership overlaps the term', () => {
    expect(overlapsTerm({ validFrom: '2026-09-01', validTo: null }, term)).toBe(true)
    expect(overlapsTerm({ validFrom: '2026-09-01', validTo: '2027-02-15' }, term)).toBe(true)
    expect(overlapsTerm({ validFrom: '2026-09-01', validTo: '2027-02-14' }, term)).toBe(false)
    expect(overlapsTerm({ validFrom: '2027-06-16', validTo: null }, term)).toBe(false)
  })

  it('is the earliest start of the memberships in the term, an older stint before it ignored', () => {
    expect(
      courseJoinDay(
        [
          { validFrom: '2025-09-01', validTo: '2026-06-30' },
          { validFrom: '2027-03-01', validTo: '2027-04-01' },
          { validFrom: '2027-02-20', validTo: '2027-02-25' },
        ],
        term,
      ),
    ).toBe('2027-02-20')
  })

  it('is the start of the membership that ended last for a leave before the term, null without any', () => {
    expect(
      courseJoinDay(
        [
          { validFrom: '2026-09-01', validTo: '2027-02-05' },
          { validFrom: '2025-09-01', validTo: '2026-06-30' },
        ],
        term,
      ),
    ).toBe('2026-09-01')
    expect(courseJoinDay([], term)).toBeNull()
    // A membership starting after the term end tells no join day.
    expect(courseJoinDay([{ validFrom: '2027-07-01', validTo: null }], term)).toBeNull()
  })
})

describe('courseLeaveApplies', () => {
  it('proposes every leave under unused_sessions and only a leave before the term under none', () => {
    expect(courseLeaveApplies('unused_sessions', '2027-04-01', term.validFrom)).toBe(true)
    expect(courseLeaveApplies('none', '2027-04-01', term.validFrom)).toBe(false)
    expect(courseLeaveApplies('none', '2027-02-10', term.validFrom)).toBe(true)
  })
})

describe('courseLeaveProposal', () => {
  it('J-CF05: Zosia used 7 of 15 sessions — owes 210.00, gets 90.00 back, instalment 3 is cancelled', () => {
    expect(
      courseLeaveProposal({ charges: zosia, usedSessions: 7, beforeTerm: false, rule: 'unused_sessions' }),
    ).toEqual({
      usedSessions: 7,
      basisSessions: 15,
      chargedAmount: 45000,
      paidAmount: 30000,
      owedAmount: 21000,
      refundAmount: 9000,
      settlementAmount: 0,
      cancelChargeIds: ['z3'],
    })
  })

  it('J-CF05 step 4: Kuba owes 120.00 after 4 of 10 sessions — his charge is cancelled, a settlement asks for it', () => {
    expect(courseLeaveProposal({ charges: kuba, usedSessions: 4, beforeTerm: false, rule: 'unused_sessions' })).toEqual(
      {
        usedSessions: 4,
        basisSessions: 10,
        chargedAmount: 30000,
        paidAmount: 0,
        owedAmount: 12000,
        refundAmount: 0,
        settlementAmount: 12000,
        cancelChargeIds: ['k1'],
      },
    )
  })

  it('rounds half up, nets discounts and never counts more sessions than the basis', () => {
    const charges: LeaveCharge[] = [
      { id: 'a', periodLabel: 'course', amount: 10001, discountAmount: 1, status: 'paid', paid: 10000, courseBasis: 3 },
    ]
    // 10000 × 1 / 3 = 3333.33 → 3333; 10000 × 2 / 3 = 6666.67 → 6667.
    expect(
      courseLeaveProposal({ charges, usedSessions: 1, beforeTerm: false, rule: 'unused_sessions' })?.owedAmount,
    ).toBe(3333)
    expect(
      courseLeaveProposal({ charges, usedSessions: 2, beforeTerm: false, rule: 'unused_sessions' })?.owedAmount,
    ).toBe(6667)
    // 5 used of a basis of 3: everything is owed and nothing changes.
    expect(courseLeaveProposal({ charges, usedSessions: 5, beforeTerm: false, rule: 'unused_sessions' })).toBeNull()
    // A negative count reads as none used.
    expect(
      courseLeaveProposal({ charges, usedSessions: -1, beforeTerm: false, rule: 'unused_sessions' })?.refundAmount,
    ).toBe(10000)
  })

  it('owes everything charged when the course has no basis', () => {
    const charges: LeaveCharge[] = [
      { id: 'a', periodLabel: 'course', amount: 5000, discountAmount: 0, status: 'open', paid: 0, courseBasis: null },
    ]
    expect(courseLeaveProposal({ charges, usedSessions: 3, beforeTerm: false, rule: 'unused_sessions' })).toEqual({
      usedSessions: 0,
      basisSessions: 0,
      chargedAmount: 5000,
      paidAmount: 0,
      owedAmount: 5000,
      refundAmount: 0,
      settlementAmount: 5000,
      cancelChargeIds: ['a'],
    })
  })

  it('before the term: owes nothing under unused_sessions, keeps what was paid under none', () => {
    const charges: LeaveCharge[] = [
      {
        id: 'p',
        periodLabel: 'course-1',
        amount: 15000,
        discountAmount: 0,
        status: 'paid',
        paid: 15000,
        courseBasis: 15,
      },
      { id: 'o', periodLabel: 'course-2', amount: 15000, discountAmount: 0, status: 'open', paid: 0, courseBasis: 15 },
    ]
    expect(courseLeaveProposal({ charges, usedSessions: 9, beforeTerm: true, rule: 'unused_sessions' })).toMatchObject({
      usedSessions: 0,
      owedAmount: 0,
      refundAmount: 15000,
      settlementAmount: 0,
      cancelChargeIds: ['o'],
    })
    expect(courseLeaveProposal({ charges, usedSessions: 0, beforeTerm: true, rule: 'none' })).toMatchObject({
      owedAmount: 15000,
      refundAmount: 0,
      settlementAmount: 0,
      cancelChargeIds: ['o'],
    })
  })

  it('keeps a partly paid charge, leaves out cancelled and settlement charges, and is null without a live charge', () => {
    const charges: LeaveCharge[] = [
      {
        id: 'x',
        periodLabel: 'course',
        amount: 30000,
        discountAmount: 0,
        status: 'partially_paid',
        paid: 5000,
        courseBasis: 10,
      },
      {
        id: 'c',
        periodLabel: 'course-2',
        amount: 9999,
        discountAmount: 0,
        status: 'cancelled',
        paid: 0,
        courseBasis: 10,
      },
      {
        id: 's',
        periodLabel: COURSE_SETTLEMENT_LABEL,
        amount: 999,
        discountAmount: 0,
        status: 'open',
        paid: 0,
        courseBasis: null,
      },
    ]
    expect(courseLeaveProposal({ charges, usedSessions: 5, beforeTerm: false, rule: 'unused_sessions' })).toEqual({
      usedSessions: 5,
      basisSessions: 10,
      chargedAmount: 30000,
      paidAmount: 5000,
      owedAmount: 15000,
      refundAmount: 0,
      settlementAmount: 10000,
      cancelChargeIds: [],
    })
    expect(
      courseLeaveProposal({ charges: charges.slice(1), usedSessions: 1, beforeTerm: false, rule: 'unused_sessions' }),
    ).toBeNull()
  })
})

describe('courseLeaveChanged', () => {
  const stored = { chargedAmount: 45000, paidAmount: 30000, owedAmount: 21000, cancelChargeIds: ['z3', 'z4'] }
  const same = {
    usedSessions: 7,
    basisSessions: 15,
    chargedAmount: 45000,
    paidAmount: 30000,
    owedAmount: 21000,
    refundAmount: 9000,
    settlementAmount: 0,
    cancelChargeIds: ['z4', 'z3'],
  }

  it('is false for the same amounts and charges in any order', () => {
    expect(courseLeaveChanged(stored, same)).toBe(false)
  })

  it('is true when the proposal is gone, an amount moved or the charges to cancel differ', () => {
    expect(courseLeaveChanged(stored, null)).toBe(true)
    expect(courseLeaveChanged(stored, { ...same, paidAmount: 45000 })).toBe(true)
    expect(courseLeaveChanged(stored, { ...same, chargedAmount: 1 })).toBe(true)
    expect(courseLeaveChanged(stored, { ...same, owedAmount: 1 })).toBe(true)
    expect(courseLeaveChanged(stored, { ...same, cancelChargeIds: ['z3'] })).toBe(true)
  })
})

describe('courseLeaveConfirmRefusal', () => {
  const base = {
    status: 'proposed' as const,
    sameVersion: true,
    proposedRefund: 9000,
    refundAmount: 9000,
    paidAmount: 30000,
    settlementAmount: 0,
    reason: null,
  }

  it('accepts the proposal as it is, and an edited refund with a reason', () => {
    expect(courseLeaveConfirmRefusal(base)).toBeNull()
    expect(courseLeaveConfirmRefusal({ ...base, refundAmount: 5000, reason: 'Agreed with the parents' })).toBeNull()
  })

  it('refuses a decided proposal or another version as stale', () => {
    expect(courseLeaveConfirmRefusal({ ...base, status: 'confirmed' })).toBe('course_leave_stale')
    expect(courseLeaveConfirmRefusal({ ...base, sameVersion: false })).toBe('course_leave_stale')
  })

  it('refuses a refund above what was paid, any refund while a settlement is due, and an edit without a reason', () => {
    expect(courseLeaveConfirmRefusal({ ...base, refundAmount: 30001, reason: 'x' })).toBe(
      'course_leave_refund_exceeds_paid',
    )
    expect(
      courseLeaveConfirmRefusal({ ...base, proposedRefund: 0, settlementAmount: 100, refundAmount: 1, reason: 'x' }),
    ).toBe('course_leave_refund_exceeds_paid')
    expect(courseLeaveConfirmRefusal({ ...base, refundAmount: 0 })).toBe('course_leave_reason_required')
  })
})

describe('courseLeaveRefundable and courseLeaveRefundOutstanding', () => {
  it('refunds what was paid unless a settlement is due', () => {
    expect(courseLeaveRefundable({ paidAmount: 30000, settlementAmount: 0 })).toBe(30000)
    expect(courseLeaveRefundable({ paidAmount: 30000, settlementAmount: 1 })).toBe(0)
  })

  it('counts what remains to refund, never below zero', () => {
    expect(courseLeaveRefundOutstanding(9000, 0)).toBe(9000)
    expect(courseLeaveRefundOutstanding(9000, 4000)).toBe(5000)
    expect(courseLeaveRefundOutstanding(9000, 15000)).toBe(0)
  })
})
