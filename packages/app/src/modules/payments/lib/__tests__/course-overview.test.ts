// Course fees spec phase 3 (#1491, REQ-CF07): the treasurer's course overview — rows per participant, the summary,
// the filters, the sort and the page.
import { describe, expect, it } from '@jest/globals'
import {
  COURSE_OVERVIEW_FILTERS,
  COURSE_OVERVIEW_SORTS,
  courseOverviewPage,
  courseOverviewRows,
  courseOverviewSummary,
  type CourseOverviewInput,
  type CourseOverviewLeave,
  type CourseOverviewQuery,
} from '../course-overview'

// Dev Academy's swim course in three instalments of 150.00 zł (J-CF04), on 2027-03-20.
const input: CourseOverviewInput = {
  term: { validFrom: '2027-02-15', validTo: '2027-06-15' },
  today: '2027-03-20',
  charges: [
    // Zosia paid instalments 1 and 2; instalment 3 is open; she left on 2027-04-01.
    {
      periodLabel: 'course',
      personId: 'zosia',
      amount: 15000,
      discountAmount: 0,
      status: 'paid',
      dueDate: '2027-02-14',
      paid: 15000,
    },
    {
      periodLabel: 'course',
      personId: 'zosia',
      amount: 15000,
      discountAmount: 0,
      status: 'paid',
      dueDate: '2027-03-14',
      paid: 15000,
    },
    {
      periodLabel: 'course',
      personId: 'zosia',
      amount: 15000,
      discountAmount: 0,
      status: 'open',
      dueDate: '2027-04-14',
      paid: 0,
    },
    // Kuba joined late and owes 300.00 zł in instalment 3.
    {
      periodLabel: 'course',
      personId: 'kuba',
      amount: 30000,
      discountAmount: 0,
      status: 'open',
      dueDate: '2027-04-14',
      paid: 0,
    },
    // Ola is behind: instalment 2 is overdue and partly paid; she has a discount.
    {
      periodLabel: 'course',
      personId: 'ola',
      amount: 15000,
      discountAmount: 1500,
      status: 'paid',
      dueDate: '2027-02-14',
      paid: 13500,
    },
    {
      periodLabel: 'course',
      personId: 'ola',
      amount: 15000,
      discountAmount: 1500,
      status: 'partially_paid',
      dueDate: '2027-03-14',
      paid: 500,
    },
    // Adam paid in part, not yet due; then a forfeited charge counts as nothing outstanding.
    {
      periodLabel: 'course',
      personId: 'adam',
      amount: 45000,
      discountAmount: 0,
      status: 'partially_paid',
      dueDate: '2027-04-14',
      paid: 100,
    },
    {
      periodLabel: 'course',
      personId: 'piotr',
      amount: 45000,
      discountAmount: 0,
      status: 'forfeited',
      dueDate: '2027-02-14',
      paid: 0,
    },
  ],
  memberships: [
    { personId: 'zosia', validFrom: '2026-09-01', validTo: '2027-04-01' },
    { personId: 'kuba', validFrom: '2027-03-15', validTo: null },
    { personId: 'ola', validFrom: '2026-09-01', validTo: '2027-01-31' },
    { personId: 'ola', validFrom: '2027-02-01', validTo: null },
    { personId: 'adam', validFrom: '2026-09-01', validTo: '2027-08-31' },
  ],
  names: new Map([
    ['zosia', { firstName: 'Zosia', lastName: 'Kowalska' }],
    ['kuba', { firstName: 'Kuba', lastName: 'Wiśniewski' }],
    ['ola', { firstName: 'Ola', lastName: 'Kowalska' }],
    ['adam', { firstName: 'Adam', lastName: 'Nowak' }],
  ]),
}

describe('courseOverviewRows', () => {
  const rows = courseOverviewRows(input)
  const byId = new Map(rows.map((row) => [row.personId, row]))

  it('sums what each participant was charged, paid and still owes', () => {
    expect(byId.get('zosia')).toMatchObject({
      chargeCount: 3,
      charged: 45000,
      paid: 30000,
      outstanding: 15000,
      status: 'partially_paid',
      joinedOn: '2026-09-01',
      lateJoiner: false,
      leftOn: '2027-04-01',
    })
    expect(byId.get('kuba')).toMatchObject({ charged: 30000, outstanding: 30000, status: 'open', lateJoiner: true })
    expect(byId.get('ola')).toMatchObject({ charged: 27000, paid: 14000, outstanding: 13000, status: 'overdue' })
    expect(byId.get('ola')?.leftOn).toBeNull()
    expect(byId.get('adam')).toMatchObject({ status: 'partially_paid', leftOn: null })
    expect(byId.get('piotr')).toMatchObject({
      outstanding: 0,
      status: 'paid',
      joinedOn: null,
      lateJoiner: false,
      firstName: null,
      lastName: null,
    })
  })

  it('totals every participant', () => {
    expect(courseOverviewSummary(rows)).toEqual({
      participants: 5,
      charged: 45000 + 30000 + 27000 + 45000 + 45000,
      paid: 30000 + 14000 + 100,
      outstanding: 15000 + 30000 + 13000 + 44900,
      lateJoiners: 1,
      left: 1,
    })
  })
})

describe('courseOverviewRows with settlements (#1492)', () => {
  const leave: CourseOverviewLeave = {
    id: 'leave-1',
    status: 'confirmed',
    leftOn: '2027-04-01',
    usedSessions: 7,
    basisSessions: 15,
    chargedAmount: 45000,
    paidAmount: 30000,
    owedAmount: 21000,
    refundAmount: 9000,
    settlementAmount: 0,
    cancelCount: 1,
    refundOutstanding: 9000,
    decisionReason: null,
    decidedAt: '2027-04-02T10:00:00.000Z',
    updatedAt: '2027-04-02T10:00:00.000Z',
  }

  it('attaches the settlement and, once confirmed, counts only the settlement charge as outstanding', () => {
    const rows = courseOverviewRows({
      ...input,
      charges: [
        // A kept, partly paid instalment past its due date and the settlement charge of 50.00 zł.
        {
          periodLabel: 'course-1',
          personId: 'zosia',
          amount: 15000,
          discountAmount: 0,
          status: 'partially_paid',
          dueDate: '2027-02-14',
          paid: 100,
        },
        {
          periodLabel: 'course-settlement',
          personId: 'zosia',
          amount: 5000,
          discountAmount: 0,
          status: 'open',
          dueDate: '2027-04-16',
          paid: 0,
        },
        {
          periodLabel: 'course',
          personId: 'kuba',
          amount: 30000,
          discountAmount: 0,
          status: 'open',
          dueDate: '2027-03-01',
          paid: 0,
        },
      ],
      leaves: new Map([
        ['zosia', leave],
        ['kuba', { ...leave, id: 'leave-2', status: 'proposed' }],
      ]),
    })
    const byId = new Map(rows.map((row) => [row.personId, row]))
    // The kept instalment counts for what was paid on it, so the row adds up: 5 100 − 100 = 5 000 (QA note 3).
    expect(byId.get('zosia')).toMatchObject({
      charged: 5100,
      paid: 100,
      outstanding: 5000,
      status: 'partially_paid',
      leave,
    })
    // A proposal changes nothing yet: Kuba's charge is still overdue.
    expect(byId.get('kuba')).toMatchObject({ outstanding: 30000, status: 'overdue', leave: { id: 'leave-2' } })
    expect(courseOverviewRows(input)[0]?.leave).toBeNull()
  })
})

describe('courseOverviewPage', () => {
  const rows = courseOverviewRows(input)
  const query = (overrides: Partial<CourseOverviewQuery> = {}): CourseOverviewQuery => ({
    page: 1,
    pageSize: 50,
    sortField: 'name',
    sortDir: 'asc',
    filter: 'all',
    ...overrides,
  })
  const ids = (overrides: Partial<CourseOverviewQuery> = {}) =>
    courseOverviewPage(rows, query(overrides)).items.map((row) => row.personId)

  it('lists the sorts and filters it knows', () => {
    expect(COURSE_OVERVIEW_SORTS).toEqual(['name', 'outstanding', 'status', 'joinedOn'])
    expect(COURSE_OVERVIEW_FILTERS).toEqual(['all', 'left', 'late', 'outstanding'])
  })

  it('sorts by name, then by the chosen field in either direction', () => {
    expect(ids()).toEqual(['piotr', 'ola', 'zosia', 'adam', 'kuba'])
    expect(ids({ sortDir: 'desc' })).toEqual(['kuba', 'adam', 'zosia', 'ola', 'piotr'])
    expect(ids({ sortField: 'outstanding', sortDir: 'desc' })).toEqual(['adam', 'kuba', 'zosia', 'ola', 'piotr'])
    expect(ids({ sortField: 'status' })).toEqual(['ola', 'kuba', 'zosia', 'adam', 'piotr'])
    // Ola's join day is the start of her membership in the term (2027-02-01), her stint before it ignored (#1492).
    expect(ids({ sortField: 'joinedOn' })).toEqual(['piotr', 'zosia', 'adam', 'ola', 'kuba'])
  })

  it('filters leavers, late joiners and anything outstanding', () => {
    expect(ids({ filter: 'left' })).toEqual(['zosia'])
    expect(ids({ filter: 'late' })).toEqual(['kuba'])
    expect(ids({ filter: 'outstanding' })).toEqual(['ola', 'zosia', 'adam', 'kuba'])
  })

  it('pages the list', () => {
    expect(courseOverviewPage(rows, query({ page: 2, pageSize: 2 }))).toMatchObject({
      total: 5,
      page: 2,
      pageSize: 2,
      totalPages: 3,
    })
    expect(ids({ page: 2, pageSize: 2 })).toEqual(['zosia', 'adam'])
    expect(courseOverviewPage([], query())).toMatchObject({ items: [], total: 0, totalPages: 1 })
  })

  it('keeps persons with the same name in a stable order', () => {
    const twins = courseOverviewRows({
      ...input,
      charges: [
        {
          periodLabel: 'course',
          personId: 'b',
          amount: 100,
          discountAmount: 0,
          status: 'open',
          dueDate: null,
          paid: 0,
        },
        {
          periodLabel: 'course',
          personId: 'a',
          amount: 100,
          discountAmount: 0,
          status: 'open',
          dueDate: null,
          paid: 0,
        },
      ],
      memberships: [],
      names: new Map(),
    })
    expect(courseOverviewPage(twins, query()).items.map((row) => row.personId)).toEqual(['a', 'b'])
  })
})

describe('courseOverviewRows for a partly paid leaver and a leave before the term (#1492 manual QA)', () => {
  const lena: CourseOverviewLeave = {
    id: 'leave-lena',
    status: 'confirmed',
    leftOn: '2027-03-01',
    usedSessions: 7,
    basisSessions: 15,
    chargedAmount: 40500,
    paidAmount: 18500,
    owedAmount: 18900,
    refundAmount: 0,
    settlementAmount: 400,
    cancelCount: 1,
    refundOutstanding: 0,
    decisionReason: null,
    decidedAt: '2027-03-02T10:00:00.000Z',
    updatedAt: '2027-03-02T10:00:00.000Z',
  }
  const charge = (periodLabel: string, amount: number, status: 'paid' | 'partially_paid' | 'open', paid: number) => ({
    periodLabel,
    personId: 'lena',
    amount,
    discountAmount: 0,
    status,
    dueDate: '2027-02-14',
    paid,
  })

  it('adds up for Lena: charged 189.00 = paid 185.00 + outstanding 4.00', () => {
    const [row] = courseOverviewRows({
      ...input,
      charges: [
        charge('course-1', 13500, 'paid', 13500),
        charge('course-2', 13500, 'partially_paid', 5000),
        { ...charge('course-settlement', 400, 'open', 0), dueDate: '2027-03-16' },
      ],
      memberships: [{ personId: 'lena', validFrom: '2026-09-01', validTo: '2027-03-01' }],
      leaves: new Map([['lena', lena]]),
    })
    expect(row).toMatchObject({ charged: 18900, paid: 18500, outstanding: 400, leftOn: '2027-03-01' })
    expect(row.charged - row.paid).toBe(row.outstanding)
  })

  it('counts a kept charge reversed below zero as nothing charged', () => {
    const [row] = courseOverviewRows({
      ...input,
      charges: [charge('course-1', 13500, 'partially_paid', -100)],
      memberships: [],
      leaves: new Map([['lena', lena]]),
    })
    expect(row.charged).toBe(0)
  })

  it('tags a leave before the term and takes the join day from that membership', () => {
    const [row] = courseOverviewRows({
      ...input,
      charges: [charge('course-1', 13500, 'paid', 13500)],
      memberships: [{ personId: 'lena', validFrom: '2026-09-01', validTo: '2027-02-05' }],
    })
    expect(row).toMatchObject({ leftOn: '2027-02-05', joinedOn: '2026-09-01', lateJoiner: false })
  })
})
