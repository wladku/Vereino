import { describe, expect, it } from '@jest/globals'
import { courseQuoteOf, quoteSessionsFrom, quotedCourseFee, type CourseQuoteFee } from '../course-quote'

// Dev Academy's swimming course (course fees spec J-CF03): 15 sessions, 450.00 zł, 2027-02-15 – 2027-06-15.
const swim: CourseQuoteFee = {
  id: 'fee-swim',
  amount: 45000,
  validFrom: '2027-02-15',
  validTo: '2027-06-15',
  sessionCount: 15,
  lateJoinRule: 'pro_rata_sessions',
}
const complete = quotedCourseFee([swim], '2027-01-10')

describe('quotedCourseFee', () => {
  it('picks the course whose term has not ended on the start day', () => {
    expect(quotedCourseFee([swim], '2027-06-15')?.id).toBe('fee-swim')
    expect(quotedCourseFee([swim], '2027-06-16')).toBeNull()
  })

  it('ignores an incomplete course fee', () => {
    expect(quotedCourseFee([{ ...swim, validTo: null }], '2027-03-01')).toBeNull()
    expect(quotedCourseFee([{ ...swim, sessionCount: null }], '2027-03-01')).toBeNull()
    expect(quotedCourseFee([{ ...swim, lateJoinRule: null }], '2027-03-01')).toBeNull()
    expect(quotedCourseFee([], '2027-03-01')).toBeNull()
  })

  it('takes the running term before the next one, then the lower id', () => {
    const next = { ...swim, id: 'fee-autumn', validFrom: '2027-09-01', validTo: '2027-12-15' }
    const twin = { ...swim, id: 'fee-a' }
    expect(quotedCourseFee([next, swim], '2027-03-01')?.id).toBe('fee-swim')
    expect(quotedCourseFee([next, swim], '2027-07-01')?.id).toBe('fee-autumn')
    expect(quotedCourseFee([swim, twin], '2027-03-01')?.id).toBe('fee-a')
  })
})

describe('quoteSessionsFrom', () => {
  it('counts from the start day inside the term and from the term start before it', () => {
    expect(quoteSessionsFrom(swim, '2027-03-15')).toBe('2027-03-15')
    expect(quoteSessionsFrom(swim, '2027-02-15')).toBe('2027-02-15')
    expect(quoteSessionsFrom(swim, '2027-01-10')).toBe('2027-02-15')
  })
})

describe('courseQuoteOf', () => {
  if (!complete) throw new Error('fixture')

  it('quotes the price for a start before the term', () => {
    expect(courseQuoteOf(complete, '2027-01-10', { sessionsInTerm: 15, sessionsLeft: 3 })).toEqual({
      feeId: 'fee-swim',
      amount: 45000,
      price: 45000,
      currency: 'PLN',
      charge: 'full',
      sessionsLeft: 15,
      sessionsInTerm: 15,
      sessionCount: 15,
      rule: 'pro_rata_sessions',
      startsOn: '2027-02-15',
      endsOn: '2027-06-15',
    })
  })

  it('quotes the pro rata part for a late joiner (J-CF03: 10 of 15 sessions left → 300.00 zł)', () => {
    const quote = courseQuoteOf(complete, '2027-03-15', { sessionsInTerm: 15, sessionsLeft: 10 })
    expect(quote).toMatchObject({ amount: 30000, charge: 'pro_rata', sessionsLeft: 10, sessionsInTerm: 15 })
  })

  it('quotes the price for a late joiner under the rule full', () => {
    const quote = courseQuoteOf({ ...complete, lateJoinRule: 'full' }, '2027-03-15', {
      sessionsInTerm: 15,
      sessionsLeft: 10,
    })
    expect(quote).toMatchObject({ amount: 45000, charge: 'full', rule: 'full' })
  })

  it('quotes nothing when no planned session is left', () => {
    const quote = courseQuoteOf(complete, '2027-06-15', { sessionsInTerm: 15, sessionsLeft: 0 })
    expect(quote).toMatchObject({ amount: 0, charge: 'none', sessionsLeft: 0 })
  })
})
