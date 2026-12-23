import { expect, test, type APIRequestContext } from '@playwright/test'
import {
  OPTIMISTIC_LOCK_HEADER,
  birthDateTurning,
  call,
  createAccount,
  createClub,
  createPerson,
  getPerson,
  uniqueSuffix,
} from '../_fixtures/club'
import { startLink } from '../_fixtures/invitation-links'
import { capturedTo, uniqueAddress } from '../_fixtures/messaging'
import { updateClubSettings } from '../_fixtures/members'
import { uiTextIn } from '../_fixtures/ui-text'

// ISSUE-1897: the login e-mail of an invited account changed by an administrator (`people.persons.update_account`)
// sends the same e-mail as "Send the invitation again" (#1872) to the new address — the club's name in the subject and
// the sender, the person's locale, 7 days, a personal `/club/i/{token}` link, no `/reset/` link — and the person's
// earlier personal link stops working (410).
test.describe.configure({ timeout: 300_000 })

const COPY_KEYS = ['title', 'body', 'cta', 'hint'] as const
const LOCALE_HEADERS = { Cookie: 'locale=en', 'Accept-Language': 'en-US' }

/** The personal invitation link of the newest e-mail to `email`, after checking it is the club's invitation sent again. */
function expectClubInvitation(email: string, count: number, clubName: string): string {
  const mails = capturedTo([email])
  expect(mails, JSON.stringify(mails)).toHaveLength(count)
  const mail = mails[count - 1]
  const text = (key: string) =>
    uiTextIn('pl', key)
      .replace(/\{club\}/g, clubName)
      .replace(/\{days\}/g, '7')
  expect(mail.subject).toBe(text('foundation.account.memberInvitationAgain.subject'))
  const sender = text('foundation.email.senderName').replace(/"/g, '\\"')
  expect(mail.from ?? '').toMatch(new RegExp(`^"${sender.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}" <`))
  for (const key of COPY_KEYS) expect(mail.text).toContain(text(`foundation.account.memberInvitationAgain.${key}`))
  expect(mail.links.some((link) => link.includes('/reset/'))).toBe(false)
  const link = mail.links.find((href) => /\/club\/i\/[A-Za-z0-9_-]{20,}$/.test(href))
  expect(link, JSON.stringify(mail.links)).toBeTruthy()
  return String(link)
}

async function changeLoginEmail(request: APIRequestContext, token: string, personId: string, email: string) {
  const current = await getPerson(request, token, personId)
  expect(current.status, JSON.stringify(current.body)).toBe(200)
  const version = String((current.body as { updatedAt?: string }).updatedAt)
  return call<{ account?: { state?: string; email?: string }; warning?: string }>(
    request,
    'PUT',
    `/api/people/persons/${personId}/account`,
    token,
    { data: { email }, headers: { ...LOCALE_HEADERS, [OPTIMISTIC_LOCK_HEADER]: version } },
  )
}

test('ISSUE-1897 a changed login e-mail of an invited account gets the club invitation with a personal link', async ({
  request,
}) => {
  const club = await createClub(request, 'issue-1897')
  try {
    const clubName = `KS Korekta ${uniqueSuffix()}`
    const settings = await updateClubSettings(request, club.adminToken, { shortName: clubName })
    expect(settings.status, JSON.stringify(settings.body)).toBe(200)

    // A guardian-age adult in Polish, invited with a mistyped address; the administrator's request is in English.
    const personId = await createPerson(request, club.adminToken, {
      firstName: 'Marta',
      lastName: 'Poprawiona',
      birthDate: birthDateTurning(38),
      preferredLocale: 'pl',
    })
    const oldEmail = uniqueAddress('issue-1897-old')
    const created = await createAccount(request, club.adminToken, personId, oldEmail)
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    club.extraUserIds.push(String(created.body?.userId))

    // A personal link the person already holds (sent again once to the old address).
    const resent = await call<{ warning?: string }>(
      request,
      'POST',
      `/api/people/persons/${personId}/account/invitation`,
      club.adminToken,
      { data: {}, headers: LOCALE_HEADERS },
    )
    expect(resent.status, JSON.stringify(resent.body)).toBe(200)
    const oldLink = expectClubInvitation(oldEmail, 2, clubName)

    // The administrator corrects the login e-mail: the new address gets the club's invitation with a new personal link.
    const newEmail = uniqueAddress('issue-1897-new')
    const changed = await changeLoginEmail(request, club.adminToken, personId, newEmail)
    expect(changed.status, JSON.stringify(changed.body)).toBe(200)
    expect(changed.body?.warning).toBeUndefined()
    expect(changed.body?.account).toMatchObject({ state: 'invited', email: newEmail })
    const newLink = expectClubInvitation(newEmail, 1, clubName)
    expect(newLink).not.toBe(oldLink)
    expect(capturedTo([oldEmail])).toHaveLength(2)

    // The earlier personal link stops working; the new one starts the password setup.
    const stale = await startLink(request, oldLink)
    expect(stale.status).toBe(410)
    const started = await startLink(request, newLink)
    expect(started.status, JSON.stringify(started.body)).toBe(200)
  } finally {
    await club.cleanup()
  }
})
