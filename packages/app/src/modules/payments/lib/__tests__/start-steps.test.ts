import { describe, expect, it } from '@jest/globals'
import { paymentsStartAnswer } from '../start-steps'

// The `payments` rules of the "Start of the club" checklist (club start checklist spec steps 6 and 7; #1845).
describe('paymentsStartAnswer', () => {
  it('is open on a fresh club', () => {
    expect(paymentsStartAnswer({ fees: 0, stripe: { configured: false, enabled: false } })).toEqual({
      fees: { done: false },
      online_payment: { done: false },
    })
  })

  it('counts fees once one exists', () => {
    expect(paymentsStartAnswer({ fees: 1, stripe: { configured: false, enabled: false } }).fees).toEqual({
      done: true,
    })
  })

  it('needs the keys stored and the integration on for online payment', () => {
    expect(paymentsStartAnswer({ fees: 0, stripe: { configured: true, enabled: false } }).online_payment).toEqual({
      done: false,
    })
    expect(paymentsStartAnswer({ fees: 0, stripe: { configured: false, enabled: true } }).online_payment).toEqual({
      done: false,
    })
    expect(paymentsStartAnswer({ fees: 0, stripe: { configured: true, enabled: true } }).online_payment).toEqual({
      done: true,
    })
  })
})
