import { describe, expect, it } from '@jest/globals'
import {
  applyEnd,
  applyExtend,
  applyMarkPaid,
  applyUpdate,
  isEmptyPatch,
  patchOf,
  validFirstPaidMonth,
  type PilotChange,
  type PilotFields,
} from '../pilot-changes'

const NOW = new Date('2027-03-25T10:00:00Z')
const SENT = new Date('2027-03-15T02:30:00Z')

function fields(overrides: Partial<PilotFields> = {}): PilotFields {
  return {
    counted: true,
    status: 'pilot',
    startDate: '2027-01-15',
    lengthMonths: 3,
    endDate: '2027-04-14',
    firstPaidMonth: '2027-05-01',
    firstPaidMonthOverridden: false,
    agreedTierLabel: null,
    decidedAt: null,
    reminder30SentAt: SENT,
    reminder7SentAt: null,
    note: null,
    ...overrides,
  }
}

function ok(change: PilotChange): PilotFields {
  if (!change.ok) throw new Error(`expected a change, got ${change.error}`)
  return change.fields
}

describe('applyUpdate', () => {
  it('recomputes the dates after a new length and clears the reminders', () => {
    const next = ok(applyUpdate(fields(), { lengthMonths: 6 }, NOW))
    expect(next).toMatchObject({ lengthMonths: 6, endDate: '2027-07-14', firstPaidMonth: '2027-08-01' })
    expect(next.reminder30SentAt).toBeNull()
  })

  it('starts a waiting pilot when the operator sets the start', () => {
    const next = ok(
      applyUpdate(
        fields({ status: 'awaiting_activation', startDate: null, endDate: null, firstPaidMonth: null }),
        { startDate: '2027-02-01' },
        NOW,
      ),
    )
    expect(next).toMatchObject({ status: 'pilot', endDate: '2027-04-30', firstPaidMonth: '2027-05-01' })
  })

  it('keeps the reminders when the end does not move', () => {
    const next = ok(applyUpdate(fields(), { note: 'promised in October', counted: false, agreedTierLabel: 'M' }, NOW))
    expect(next).toMatchObject({ note: 'promised in October', counted: false, agreedTierLabel: 'M' })
    expect(next.reminder30SentAt).toBe(SENT)
  })

  it('sets and clears the first paid month override', () => {
    const set = ok(applyUpdate(fields(), { firstPaidMonth: '2027-07-01' }, NOW))
    expect(set).toMatchObject({ firstPaidMonth: '2027-07-01', firstPaidMonthOverridden: true })
    const cleared = ok(applyUpdate(set, { firstPaidMonth: null }, NOW))
    expect(cleared).toMatchObject({ firstPaidMonth: '2027-05-01', firstPaidMonthOverridden: false })
  })

  it('refuses invalid values', () => {
    expect(applyUpdate(fields(), { lengthMonths: 37 }, NOW)).toEqual({ ok: false, error: 'length_too_long' })
    expect(applyUpdate(fields(), { firstPaidMonth: '2027-07-02' }, NOW)).toEqual({
      ok: false,
      error: 'invalid_first_paid_month',
    })
    expect(applyUpdate(fields(), { firstPaidMonth: '2026-12-01' }, NOW)).toEqual({
      ok: false,
      error: 'invalid_first_paid_month',
    })
    expect(
      applyUpdate(fields({ startDate: null, status: 'awaiting_activation' }), { status: 'deciding' }, NOW),
    ).toEqual({ ok: false, error: 'start_date_required' })
  })

  it('corrects the status and the decision time', () => {
    const ended = ok(applyUpdate(fields(), { status: 'ended' }, NOW))
    expect(ended).toMatchObject({ status: 'ended', decidedAt: NOW })
    const kept = ok(applyUpdate(ended, { status: 'paid' }, new Date('2027-04-01T00:00:00Z')))
    expect(kept.decidedAt).toBe(NOW)
    expect(ok(applyUpdate(ended, { status: 'pilot' }, NOW)).decidedAt).toBeNull()
  })
})

describe('applyMarkPaid', () => {
  it('records the decision, the tier and whether the month was moved', () => {
    const next = ok(
      applyMarkPaid(fields({ status: 'deciding' }), { firstPaidMonth: '2027-05-01', agreedTierLabel: 'M' }, NOW),
    )
    expect(next).toMatchObject({
      status: 'paid',
      decidedAt: NOW,
      agreedTierLabel: 'M',
      firstPaidMonthOverridden: false,
    })
    const moved = ok(applyMarkPaid(fields(), { firstPaidMonth: '2027-06-01', agreedTierLabel: 'S' }, NOW))
    expect(moved.firstPaidMonthOverridden).toBe(true)
  })

  it('refuses a club that has not started or has left, and an invalid month', () => {
    expect(
      applyMarkPaid(fields({ status: 'ended' }), { firstPaidMonth: '2027-05-01', agreedTierLabel: 'M' }, NOW),
    ).toEqual({ ok: false, error: 'pilot_invalid_transition' })
    expect(applyMarkPaid(fields(), { firstPaidMonth: '2027-05-03', agreedTierLabel: 'M' }, NOW)).toEqual({
      ok: false,
      error: 'invalid_first_paid_month',
    })
  })
})

describe('applyExtend', () => {
  it('adds months, returns to pilot and recomputes the first paid month', () => {
    const next = ok(
      applyExtend(
        fields({ status: 'deciding', firstPaidMonth: '2027-07-01', firstPaidMonthOverridden: true }),
        1,
        '2027-03-25',
      ),
    )
    expect(next).toMatchObject({
      status: 'pilot',
      lengthMonths: 4,
      endDate: '2027-05-14',
      firstPaidMonth: '2027-06-01',
      firstPaidMonthOverridden: false,
      reminder30SentAt: null,
    })
  })

  it('counts from today after the end', () => {
    const next = ok(applyExtend(fields({ status: 'no_decision' }), 1, '2027-05-02'))
    expect(next).toMatchObject({ endDate: '2027-06-01', lengthMonths: 5 })
  })

  it('refuses closed rows, rows without a start and lengths above the maximum', () => {
    expect(applyExtend(fields({ status: 'paid' }), 1, '2027-03-25')).toEqual({
      ok: false,
      error: 'pilot_invalid_transition',
    })
    expect(applyExtend(fields({ startDate: null, status: 'no_decision' }), 1, '2027-03-25')).toEqual({
      ok: false,
      error: 'pilot_invalid_transition',
    })
    expect(applyExtend(fields({ lengthMonths: 30 }), 12, '2027-03-25')).toEqual({ ok: false, error: 'length_too_long' })
  })
})

describe('applyEnd and helpers', () => {
  it('ends once', () => {
    expect(ok(applyEnd(fields(), NOW))).toMatchObject({ status: 'ended', decidedAt: NOW })
    expect(applyEnd(fields({ status: 'ended' }), NOW)).toEqual({ ok: false, error: 'pilot_invalid_transition' })
  })

  it('checks first paid months and empty patches', () => {
    expect(validFirstPaidMonth('2027-05-01', null)).toBe(true)
    expect(validFirstPaidMonth('2027-01-01', '2027-01-15')).toBe(false)
    expect(isEmptyPatch({})).toBe(true)
    expect(isEmptyPatch({ note: null })).toBe(false)
    expect(patchOf({ id: 'x', updatedAt: 'v', reason: 'r', lengthMonths: 6 })).toEqual({
      startDate: undefined,
      lengthMonths: 6,
      firstPaidMonth: undefined,
      agreedTierLabel: undefined,
      counted: undefined,
      status: undefined,
      note: undefined,
    })
    expect(isEmptyPatch(patchOf({ id: 'x', updatedAt: 'v', reason: 'r' }))).toBe(true)
  })
})
