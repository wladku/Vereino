import { describe, expect, it } from '@jest/globals'
import en from '../../i18n/en.json'
import pl from '../../i18n/pl.json'
import { clubSenderName, memberInvitationCopy, type InvitationTranslate } from '../invitation-copy'

/** The catalog's text (or the fallback) with `{club}` filled, as the platform's fallback translator does. */
function createFallbackTranslator(dictionary: Record<string, string>): InvitationTranslate {
  return (key, fallback, params) => (dictionary[key] ?? fallback).replace(/\{club\}/g, params.club)
}

const params = { club: 'KS Victoria' }

describe('memberInvitationCopy (#1798, #1899)', () => {
  it('names the club in every part, from the catalog keys of the e-mail', () => {
    const t = createFallbackTranslator(en)
    expect(memberInvitationCopy(t, params)).toEqual({
      subject: 'KS Victoria invites you to Vereino',
      copy: {
        preview: 'Set your password to join KS Victoria',
        title: 'Invitation from KS Victoria',
        body: expect.stringContaining('KS Victoria created an account for you in Vereino'),
        cta: 'Set your password',
        hint: expect.stringContaining('without a password the account stays inactive'),
      },
    })
  })

  it('renders the Polish catalog', () => {
    const t = createFallbackTranslator(pl)
    const { subject, copy } = memberInvitationCopy(t, params)
    expect(subject).toBe('KS Victoria zaprasza Cię do Vereino')
    expect(copy.cta).toBe('Ustaw hasło')
  })

  it('falls back to the English text when the catalog lacks a key', () => {
    const { subject, copy } = memberInvitationCopy(createFallbackTranslator({}), params)
    expect(subject).toBe('KS Victoria invites you to Vereino')
    expect(copy.title).toBe('Invitation from KS Victoria')
  })
})

describe('clubSenderName', () => {
  it('is "<club> via Vereino" in the catalog of the locale', () => {
    expect(clubSenderName(createFallbackTranslator(en), params)).toBe('KS Victoria via Vereino')
    expect(clubSenderName(createFallbackTranslator(pl), params)).toBe('KS Victoria przez Vereino')
    expect(clubSenderName(createFallbackTranslator({}), params)).toBe('KS Victoria via Vereino')
  })
})
