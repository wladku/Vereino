// #1946: the collapsed summary of a ward's consents on the member profile — given, total, and waiting for an answer.
import { describe, expect, it } from '@jest/globals'
import { consentNeedsAnswer, summarizeWardConsents, type SummaryConsent } from '../ward-consent-summary'

const KASIA = '22222222-2222-4222-8222-222222222222'
const ADMIN = '33333333-3333-4333-8333-333333333333'
const AT = '2026-12-20T10:00:00.000Z'
const KINDS = ['regulations', 'image', 'trips'] as const

const given = (by: string | null = KASIA): SummaryConsent => ({ granted: true, at: AT, byPersonId: by })
const withdrawn: SummaryConsent = { granted: false, at: AT, byPersonId: KASIA }
const open: SummaryConsent = { granted: false, at: null, byPersonId: null }

describe('consentNeedsAnswer', () => {
  it('asks for an answer while nobody decided the consent', () => {
    expect(consentNeedsAnswer('trips', open, KASIA)).toBe(true)
  })

  it('takes a withdrawal or a grant as an answer', () => {
    expect(consentNeedsAnswer('trips', withdrawn, KASIA)).toBe(false)
    expect(consentNeedsAnswer('regulations', given(), KASIA)).toBe(false)
  })

  it('asks the guardian about an image grant recorded by someone else (BR-I04)', () => {
    expect(consentNeedsAnswer('image', given(ADMIN), KASIA)).toBe(true)
    expect(consentNeedsAnswer('image', given(KASIA), KASIA)).toBe(false)
  })

  it('reads a grant by someone else on another kind, or without an owner, as given', () => {
    expect(consentNeedsAnswer('trips', given(ADMIN), KASIA)).toBe(false)
    expect(consentNeedsAnswer('image', given(ADMIN), undefined)).toBe(false)
  })
})

describe('summarizeWardConsents', () => {
  it('counts given, total and waiting consents', () => {
    expect(summarizeWardConsents(KINDS, { regulations: given(), image: given(ADMIN), trips: open }, KASIA)).toEqual({
      given: 1,
      total: 3,
      needsAnswer: 2,
    })
  })

  it('counts a withdrawal as neither given nor waiting', () => {
    expect(summarizeWardConsents(KINDS, { regulations: given(), image: given(), trips: withdrawn }, KASIA)).toEqual({
      given: 2,
      total: 3,
      needsAnswer: 0,
    })
  })
})
