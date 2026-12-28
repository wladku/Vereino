// What to fix on the bulk invitation page (#2047): the tab hints, the row fixes and the failure guidance.
import { describe, expect, it } from '@jest/globals'
import { BULK_FAILURE_CODES, failureGuidance, knownFailureCode, rowFix, tabHintKey } from '../bulk-invitation-hints'

describe('tabHintKey', () => {
  it('names one hint per tab', () => {
    expect(tabHintKey('sharedEmail')).toBe('people.invitations.bulk.hint.sharedEmail')
    expect(tabHintKey('toInvite')).toBe('people.invitations.bulk.hint.toInvite')
  })
})

describe('rowFix', () => {
  it('has no fix where nothing is to fix', () => {
    expect(rowFix('toInvite', null)).toBeNull()
    expect(rowFix('joined', null)).toBeNull()
  })

  it('takes the tab when the row has no own reason', () => {
    expect(rowFix('noEmail', null)).toEqual({ labelKey: 'people.invitations.bulk.fix.noEmail', personTab: 'details' })
    expect(rowFix('sharedEmail', null)).toEqual({
      labelKey: 'people.invitations.bulk.fix.sharedEmail',
      personTab: 'details',
    })
    expect(rowFix('invited', null)).toEqual({ labelKey: 'people.invitations.bulk.fix.invited', personTab: 'account' })
  })

  it('takes the row reason in the shared "No birth date" tab', () => {
    expect(rowFix('noBirthDate', 'noBirthDate')?.labelKey).toBe('people.invitations.bulk.fix.noBirthDate')
    expect(rowFix('noBirthDate', 'belowAge')).toEqual({
      labelKey: 'people.invitations.bulk.fix.belowAge',
      personTab: 'details',
    })
  })
})

describe('knownFailureCode', () => {
  it('keeps a known code and reads any other as other', () => {
    for (const code of BULK_FAILURE_CODES) expect(knownFailureCode(code)).toBe(code)
    expect(knownFailureCode('rate_limited')).toBe('other')
  })
})

describe('failureGuidance', () => {
  it('gives a taken e-mail the shared e-mail fix on Details', () => {
    expect(failureGuidance('email_taken')).toEqual({
      reasonKey: 'people.invitations.bulk.failure.email_taken',
      hintKey: 'people.invitations.bulk.failureHint.email_taken',
      fix: { labelKey: 'people.invitations.bulk.fix.sharedEmail', personTab: 'details' },
    })
  })

  it('sends a failed e-mail and an existing account to Account', () => {
    expect(failureGuidance('invite_email_failed').fix.personTab).toBe('account')
    expect(failureGuidance('account_exists').fix).toEqual({
      labelKey: 'people.invitations.bulk.fix.account',
      personTab: 'account',
    })
  })

  it('maps the age and birth date failures to their row fixes', () => {
    expect(failureGuidance('account_age_below_threshold').fix.labelKey).toBe('people.invitations.bulk.fix.belowAge')
    expect(failureGuidance('account_birth_date_required').fix.labelKey).toBe('people.invitations.bulk.fix.noBirthDate')
  })

  it('reads an unknown code as other', () => {
    expect(failureGuidance('boom')).toEqual({
      reasonKey: 'people.invitations.bulk.failure.other',
      hintKey: 'people.invitations.bulk.failureHint.other',
      fix: { labelKey: 'people.invitations.bulk.fix.other', personTab: 'details' },
    })
  })
})
