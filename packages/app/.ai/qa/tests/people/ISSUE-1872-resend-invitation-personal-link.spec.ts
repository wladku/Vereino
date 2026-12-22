import { expect, test, type APIRequestContext } from '@playwright/test'
import {
  birthDateTurning,
  call,
  createAccount,
  createClub,
  createPerson,
  getPerson,
  uniqueSuffix,
} from '../_fixtures/club'
import { confirmPassword, pathOf, startLink } from '../_fixtures/invitation-links'
import { capturedTo, uniqueAddress } from '../_fixtures/messaging'
import { updateClubSettings } from '../_fixtures/members'
import { uiTextIn } from '../_fixtures/ui-text'

// ISSUE-1872: "Send the invitation again" (`people.persons.resend_invitation`) sends the club's own invitation — the
// club's name in the subject and the sender ("<club> via Vereino"), the 7-day validity, in the person's locale — with a
// fresh personal invitation link (`/club/i/{token}`, 7 days), never the platform's 60-minute reset link. The link opens
// the club's invitation page and leads to the password setup; a second re-send ends the first link.
test.describe.configure({ timeout: 300_000 })

const COPY_KEYS = ['title', 'body', 'cta', 'hint'] as const

function resend(request: APIRequestContext, token: string, personId: string) {
  return call<{ sentAt?: string; warning?: string }>(
    request,
    'POST',
    `/api/people/persons/${personId}/account/invitation`,
    token,
    { data: {}, headers: { Cookie: 'locale=en', 'Accept-Language': 'en-US' } },
  )
}

/** The personal invitation link of the newest e-mail to `email`, after checking it is the club's re-sent invitation. */
function expectResentInvitation(email: string, count: number, clubName: string): string {
  const mails = capturedTo([email])
  expect(mails, JSON.stringify(mails)).toHaveLength(count)
  const mail = mails[count - 1]
  const text = (key: string) =>
    uiTextIn('pl', key)
      .replace(/\{club\}/g, clubName)
      .replace(/\{days\}/g, '7')
  expect(mail.subject).toBe(text('foundation.account.memberInvitationAgain.subject'))
  expect(mail.subject).toContain(clubName)
  const sender = text('foundation.email.senderName').replace(/"/g, '\\"')
  expect(mail.from ?? '').toMatch(new RegExp(`^"${sender.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}" <`))
  for (const key of COPY_KEYS) expect(mail.text).toContain(text(`foundation.account.memberInvitationAgain.${key}`))
  expect(mail.links.some((link) => link.includes('/reset/'))).toBe(false)
  const link = mail.links.find((href) => /\/club\/i\/[A-Za-z0-9_-]{20,}$/.test(href))
  expect(link, JSON.stringify(mail.links)).toBeTruthy()
  return String(link)
}

test('ISSUE-1872 the invitation sent again is the club e-mail with a 7-day personal link', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'issue-1872')
  try {
    const clubName = `KS Victoria ${uniqueSuffix()}`
    const settings = await updateClubSettings(request, club.adminToken, { shortName: clubName })
    expect(settings.status, JSON.stringify(settings.body)).toBe(200)

    // An adult member (no guardian of anyone) in Polish, invited by an administrator whose request is in English.
    const personId = await createPerson(request, club.adminToken, {
      firstName: 'Zofia',
      lastName: 'Ponowna',
      birthDate: birthDateTurning(35),
      preferredLocale: 'pl',
    })
    const email = uniqueAddress('issue-1872')
    const created = await createAccount(request, club.adminToken, personId, email)
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    club.extraUserIds.push(String(created.body?.userId))
    expect(capturedTo([email])).toHaveLength(1)

    // Sent again: the club's e-mail in the person's locale with a personal link (the e-mail is sent before the answer).
    const first = await resend(request, club.adminToken, personId)
    expect(first.status, JSON.stringify(first.body)).toBe(200)
    expect(first.body?.warning).toBeUndefined()
    const firstLink = expectResentInvitation(email, 2, clubName)

    // Sent once more: a new link; the earlier one stops working (only the newest personal link works).
    const second = await resend(request, club.adminToken, personId)
    expect(second.status, JSON.stringify(second.body)).toBe(200)
    const secondLink = expectResentInvitation(email, 3, clubName)
    expect(secondLink).not.toBe(firstLink)
    const stale = await startLink(request, firstLink)
    expect(stale.status).toBe(410)

    // The link opens the club's invitation page and leads to the password setup; the account becomes active.
    await page.goto(pathOf(secondLink))
    await expect(page.getByTestId('invitation-page')).toHaveAttribute('data-state', 'valid')
    await expect(page.getByText(clubName).first()).toBeVisible()
    const started = await startLink(request, secondLink)
    expect(started.status, JSON.stringify(started.body)).toBe(200)
    expect(String(started.body?.url)).toContain('/reset/')
    await confirmPassword(request, String(started.body?.url))
    const activated = await getPerson(request, club.adminToken, personId)
    expect((activated.body as { account?: { state?: string } }).account?.state).toBe('active')
  } finally {
    await club.cleanup()
  }
})
