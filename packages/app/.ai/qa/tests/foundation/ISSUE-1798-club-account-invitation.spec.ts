import { expect, test } from '@playwright/test'
import { birthDateTurning, createAccount, createClub, createPerson, uniqueSuffix } from '../_fixtures/club'
import { capturedTo, uniqueAddress } from '../_fixtures/messaging'
import { updateClubSettings } from '../_fixtures/members'
import { uiTextIn } from '../_fixtures/ui-text'

// ISSUE-1798: "Create account" on a person (`people.persons.create_account`) sends the club's own invitation — the
// club's name in the subject and the sender ("<club> via Vereino"), who invites and why, "Open the invitation", the
// 7-day validity of its personal invitation link (#2049) and the "ignore it" hint, in the person's locale — and never
// the platform's bare "You have been invited" (`auth.users.create` with `sendInviteEmail`). Exactly one e-mail reaches
// the address.
test.describe.configure({ timeout: 300_000 })

type Locale = 'en' | 'pl'

const COPY_KEYS = ['title', 'body', 'cta', 'hint'] as const

function expectClubInvitation(email: string, locale: Locale, clubName: string): void {
  const mails = capturedTo([email])
  // One e-mail only: the platform's own invitation is not sent next to the club's.
  expect(mails, JSON.stringify(mails)).toHaveLength(1)
  const [mail] = mails
  const club = (key: string) =>
    uiTextIn(locale, key)
      .replace(/\{club\}/g, clubName)
      .replace(/\{days\}/g, '7')
  expect(mail.subject).toBe(club('foundation.account.memberInvitation.subject'))
  expect(mail.subject).toContain(clubName)
  const sender = club('foundation.email.senderName').replace(/"/g, '\\"')
  expect(mail.from ?? '').toMatch(new RegExp(`^"${sender.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}" <`))
  for (const key of COPY_KEYS) expect(mail.text).toContain(club(`foundation.account.memberInvitation.${key}`))
  expect(mail.links.some((link) => link.includes('/reset/'))).toBe(false)
  expect(mail.links.some((link) => /\/club\/i\/[A-Za-z0-9_-]{20,}$/.test(link))).toBe(true)
}

test('ISSUE-1798 "Create account" sends the club invitation in the person locale and no platform invite', async ({
  request,
}) => {
  const club = await createClub(request, 'issue-1798')
  try {
    const clubName = `KS Victoria ${uniqueSuffix()}`
    const settings = await updateClubSettings(request, club.adminToken, { shortName: clubName })
    expect(settings.status, JSON.stringify(settings.body)).toBe(200)

    // A Polish person invited by an administrator whose request is in English: the e-mail follows the person.
    const polishId = await createPerson(request, club.adminToken, {
      firstName: 'Zofia',
      lastName: 'Zaproszona',
      birthDate: birthDateTurning(35),
      preferredLocale: 'pl',
    })
    const polishEmail = uniqueAddress('issue-1798-pl')
    const polish = await createAccount(request, club.adminToken, polishId, polishEmail, {
      Cookie: 'locale=en',
      'Accept-Language': 'en-US',
    })
    expect(polish.status, JSON.stringify(polish.body)).toBe(201)
    expect(polish.body?.warning).toBeUndefined()
    club.extraUserIds.push(String(polish.body?.userId))

    // And the reverse.
    const englishId = await createPerson(request, club.adminToken, {
      firstName: 'John',
      lastName: 'Invited',
      birthDate: birthDateTurning(35),
      preferredLocale: 'en',
    })
    const englishEmail = uniqueAddress('issue-1798-en')
    const english = await createAccount(request, club.adminToken, englishId, englishEmail, {
      Cookie: 'locale=pl',
      'Accept-Language': 'pl-PL',
    })
    expect(english.status, JSON.stringify(english.body)).toBe(201)
    expect(english.body?.warning).toBeUndefined()
    club.extraUserIds.push(String(english.body?.userId))

    // The e-mails are sent before the response, so the capture is complete.
    expectClubInvitation(polishEmail, 'pl', clubName)
    expectClubInvitation(englishEmail, 'en', clubName)
  } finally {
    await club.cleanup()
  }
})
