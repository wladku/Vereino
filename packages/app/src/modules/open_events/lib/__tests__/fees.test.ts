import { describe, expect, it } from '@jest/globals'
import {
  FEE_STATES,
  acceptedFee,
  closingCancelsCharge,
  confirmedTierProblem,
  feeCancellable,
  feeDueDate,
  feePayerLabel,
  feeRecordable,
  feeStateOfCharge,
  feeStateOnClose,
  formatFee,
  paidAfterClose,
} from '../fees'

// Entry fees (open tournaments spec phase 3, DD-OE09, DD-OE10, BR-OE7, BR-OE8; #1113).
describe('entry fees (DD-OE09, BR-OE7, BR-OE8)', () => {
  it('declares the fee states', () => {
    expect(FEE_STATES).toEqual(['none', 'due', 'paid', 'cancelled'])
  })

  it('lets the organiser confirm the member tier for an individual entry only', () => {
    expect(confirmedTierProblem('team', 'member')).toBe('fee_tier_invalid')
    expect(confirmedTierProblem('team', 'partner')).toBeNull()
    expect(confirmedTierProblem('individual', 'member')).toBeNull()
  })

  it('fixes the fee of the confirmed tier; a fee of 0 is nothing due', () => {
    const category = { feeStandard: 15000, feeMember: 0, feePartner: 10000 }
    expect(acceptedFee(category, 'partner')).toEqual({ amount: 10000, state: 'due' })
    expect(acceptedFee(category, 'standard')).toEqual({ amount: 15000, state: 'due' })
    expect(acceptedFee(category, 'member')).toEqual({ amount: 0, state: 'none' })
  })

  it('cancels the charge of a cancelled event always and of a withdrawal until the deadline', () => {
    const deadline = new Date('2026-12-10T19:00:00Z')
    expect(closingCancelsCharge('event_cancelled', deadline, new Date('2026-12-12T10:00:00Z'))).toBe(true)
    expect(closingCancelsCharge('withdrawn', deadline, new Date('2026-12-10T18:59:59Z'))).toBe(true)
    expect(closingCancelsCharge('withdrawn', deadline, new Date('2026-12-10T19:00:00Z'))).toBe(false)
    expect(closingCancelsCharge('withdrawn', null, new Date('2026-12-12T10:00:00Z'))).toBe(true)
  })

  it('moves only a due fee whose charge was cancelled', () => {
    expect(feeStateOnClose('due', 'cancelled')).toBe('cancelled')
    expect(feeStateOnClose('due', 'kept')).toBe('due')
    expect(feeStateOnClose('paid', 'cancelled')).toBe('paid')
    expect(feeStateOnClose('none', 'cancelled')).toBe('none')
    expect(feeStateOnClose('cancelled', 'kept')).toBe('cancelled')
  })

  it('records a due fee with a charge and cancels by hand only that of a closed entry', () => {
    expect(feeRecordable({ feeState: 'due', chargeId: 'c1' })).toBe(true)
    expect(feeRecordable({ feeState: 'due', chargeId: null })).toBe(false)
    expect(feeRecordable({ feeState: 'paid', chargeId: 'c1' })).toBe(false)
    expect(feeCancellable({ state: 'withdrawn', feeState: 'due', chargeId: 'c1' })).toBe(true)
    expect(feeCancellable({ state: 'accepted', feeState: 'due', chargeId: 'c1' })).toBe(false)
    expect(feeCancellable({ state: 'withdrawn', feeState: 'paid', chargeId: 'c1' })).toBe(false)
  })

  it('lists a paid fee of a closed entry as paid after cancel', () => {
    expect(paidAfterClose({ state: 'cancelled', feeState: 'paid' })).toBe(true)
    expect(paidAfterClose({ state: 'withdrawn', feeState: 'paid' })).toBe(true)
    expect(paidAfterClose({ state: 'accepted', feeState: 'paid' })).toBe(false)
    expect(paidAfterClose({ state: 'cancelled', feeState: 'cancelled' })).toBe(false)
  })

  it('reads the fee state from the charge status, keeping the cache for an unknown charge', () => {
    expect(feeStateOfCharge('paid', 'due')).toBe('paid')
    expect(feeStateOfCharge('cancelled', 'due')).toBe('cancelled')
    expect(feeStateOfCharge('forfeited', 'due')).toBe('cancelled')
    expect(feeStateOfCharge('open', 'paid')).toBe('due')
    expect(feeStateOfCharge('partially_paid', 'paid')).toBe('due')
    expect(feeStateOfCharge(undefined, 'paid')).toBe('paid')
  })

  it('names a team and its club, or the guardian, as the payer — never the child', () => {
    const contact = { contactFirstName: 'Anna', contactLastName: 'Nowak' }
    expect(feePayerLabel({ kind: 'team', teamName: 'Orlik', clubName: 'KS Wola', ...contact })).toBe('Orlik (KS Wola)')
    expect(feePayerLabel({ kind: 'team', teamName: 'Orlik', clubName: null, ...contact })).toBe('Orlik')
    expect(feePayerLabel({ kind: 'team', ...contact })).toBe('')
    expect(feePayerLabel({ kind: 'team', clubName: 'KS Wola', ...contact })).toBe('(KS Wola)')
    expect(feePayerLabel({ kind: 'individual', teamName: null, ...contact })).toBe('Anna Nowak')
  })

  it('dates the charge on the event day, never before today', () => {
    expect(feeDueDate('2026-12-13', '2026-12-04')).toBe('2026-12-13')
    expect(feeDueDate('2026-12-01', '2026-12-04')).toBe('2026-12-04')
    expect(feeDueDate(null, '2026-12-04')).toBe('2026-12-04')
  })

  it('formats a fee in the reader language, plainly for an unknown currency', () => {
    expect(formatFee(15000, 'PLN', 'en').replace(/\s/g, ' ')).toBe('PLN 150.00')
    expect(formatFee(1250, 'x', 'en')).toBe('12.50 x')
  })
})
