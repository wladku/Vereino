import { describe, expect, it } from '@jest/globals'
import en from '../../i18n/en.json'
import pl from '../../i18n/pl.json'
import {
  clubSenderName,
  memberInvitationAgainCopy,
  memberInvitationCopy,
  type InvitationTranslate,
} from '../invitation-copy'

/** The catalog's text (or the fallback) with `{club}` and `{days}` filled, as the platform's fallback translator does. */
function createFallbackTranslator(dictionary: Record<string, string>): InvitationTranslate {
  return (key, fallback, params) =>
    (dictionary[key] ?? fallback)
      .replace(/\{club\}/g, params.club)
      .replace(/\{days\}/g, 'days' in params ? String(params.days) : '{days}')
}

const params = { club: 'KS Victoria', days: 7 }

describe('memberInvitationCopy (#1798, #1899, #2049)', () => {
  it('names the club in every part and the 7-day link, from the catalog keys of the e-mail', () => {
    const t = createFallbackTranslator(en)
    expect(memberInvitationCopy(t, params)).toEqual({
      subject: 'KS Victoria invites you to Vereino',
      copy: {
        preview: 'Set your password to join KS Victoria',
        title: 'Invitation from KS Victoria',
        body: expect.stringContaining('KS Victoria created an account for you in Vereino'),
        cta: 'Open the invitation',
        hint: expect.stringContaining('without a password the account stays inactive'),
      },
    })
    const { copy } = memberInvitationCopy(t, params)
    expect(copy.body).toContain('The link is valid for 7 days.')
    expect(copy.body).not.toContain('48')
  })

  it('renders the Polish catalog', () => {
    const t = createFallbackTranslator(pl)
    const { subject, copy } = memberInvitationCopy(t, params)
    expect(subject).toBe('KS Victoria zaprasza Cię do Vereino')
    expect(copy.cta).toBe('Otwórz zaproszenie')
    expect(copy.body).toContain('Link jest ważny 7 dni.')
  })

  it('falls back to the English text when the catalog lacks a key', () => {
    const { subject, copy } = memberInvitationCopy(createFallbackTranslator({}), params)
    expect(subject).toBe('KS Victoria invites you to Vereino')
    expect(copy.title).toBe('Invitation from KS Victoria')
    expect(copy.body).toContain('The link is valid for 7 days.')
  })
})

describe('memberInvitationAgainCopy (#1872, #1897)', () => {
  it('says the invitation was sent again, with the link lifetime', () => {
    const { subject, copy } = memberInvitationAgainCopy(createFallbackTranslator(en), params)
    expect(subject).toBe('KS Victoria sent your invitation again')
    expect(copy.cta).toBe('Open the invitation')
    expect(copy.body).toContain('The link is valid for 7 days.')
  })

  it('renders the Polish catalog and falls back to English', () => {
    expect(memberInvitationAgainCopy(createFallbackTranslator(pl), params).copy.body).toContain(
      'Link jest ważny 7 dni.',
    )
    const fallback = memberInvitationAgainCopy(createFallbackTranslator({}), params)
    expect(fallback.copy.preview).toBe('Join KS Victoria in Vereino')
    expect(fallback.copy.title).toBe('Invitation from KS Victoria')
    expect(fallback.copy.hint).toContain('without a password the account stays inactive')
  })
})

describe('clubSenderName', () => {
  it('is "<club> via Vereino" in the catalog of the locale', () => {
    const club = { club: 'KS Victoria' }
    expect(clubSenderName(createFallbackTranslator(en), club)).toBe('KS Victoria via Vereino')
    expect(clubSenderName(createFallbackTranslator(pl), club)).toBe('KS Victoria przez Vereino')
    expect(clubSenderName(createFallbackTranslator({}), club)).toBe('KS Victoria via Vereino')
  })
})
