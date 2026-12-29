import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import {
  birthDateTurning,
  call,
  createAccount,
  createClub,
  createPerson,
  getPerson,
  uniqueSuffix,
  type Club,
} from '../_fixtures/club'
import { confirmPassword, pathOf, startLink } from '../_fixtures/invitation-links'
import { updateClubSettings } from '../_fixtures/members'
import { capturedTo, uniqueAddress } from '../_fixtures/messaging'
import { uiTextIn } from '../_fixtures/ui-text'

// ISSUE-2049 (gap analysis round 3, P32): "Create account" on a person (`people.persons.create_account`) sends the
// club's first invitation with a fresh 7-day personal invitation link (`/club/i/{token}`), not the platform's 48-hour
// password-setup link: the e-mail says 7 days in the person's locale, the link lives 7 days and opens the club's
// invitation page, which leads to the password setup. A used link stops working once the account is active, and a
// link replaced by "Send the invitation again" stops working as for the re-send (#1872).
test.describe.configure({ timeout: 300_000 })

const COPY_KEYS = ['title', 'body', 'cta', 'hint'] as const
const DAY_MS = 24 * 60 * 60 * 1000

/** The personal link of the one e-mail to `email`, after checking it is the club's first invitation in Polish. */
function expectFirstInvitation(email: string, clubName: string): string {
  const mails = capturedTo([email])
  expect(mails, JSON.stringify(mails)).toHaveLength(1)
  const [mail] = mails
  const text = (key: string) =>
    uiTextIn('pl', key)
      .replace(/\{club\}/g, clubName)
      .replace(/\{days\}/g, '7')
  expect(mail.subject).toBe(text('foundation.account.memberInvitation.subject'))
  for (const key of COPY_KEYS) expect(mail.text).toContain(text(`foundation.account.memberInvitation.${key}`))
  expect(mail.text).not.toMatch(/48 (godzin|hours)/)
  expect(mail.links.some((link) => link.includes('/reset/'))).toBe(false)
  const link = mail.links.find((href) => /\/club\/i\/[A-Za-z0-9_-]{20,}$/.test(href))
  expect(link, JSON.stringify(mail.links)).toBeTruthy()
  return String(link)
}

/** A Polish adult with an invited account at a fresh address. */
async function invitedPerson(request: APIRequestContext, club: Club, lastName: string) {
  const personId = await createPerson(request, club.adminToken, {
    firstName: 'Zofia',
    lastName,
    birthDate: birthDateTurning(35),
    preferredLocale: 'pl',
  })
  const email = uniqueAddress(`issue-2049-${lastName.toLowerCase()}`)
  // The administrator's request is in English: the e-mail follows the person.
  const created = await createAccount(request, club.adminToken, personId, email, {
    Cookie: 'locale=en',
    'Accept-Language': 'en-US',
  })
  expect(created.status, JSON.stringify(created.body)).toBe(201)
  expect(created.body?.warning).toBeUndefined()
  club.extraUserIds.push(String(created.body?.userId))
  return { personId, email }
}

async function accountState(request: APIRequestContext, club: Club, personId: string) {
  const person = await getPerson(request, club.adminToken, personId)
  return (person.body as { account?: { state?: string } }).account?.state
}

test('ISSUE-2049 the first invitation carries the 7-day personal link', async ({ page, request }) => {
  const club = await createClub(request, 'issue-2049')
  try {
    const clubName = `KS Victoria ${uniqueSuffix()}`
    const settings = await updateClubSettings(request, club.adminToken, { shortName: clubName })
    expect(settings.status, JSON.stringify(settings.body)).toBe(200)

    // 1. The first invitation: the club's e-mail, 7 days, a personal link that lives 7 days (one link of the person).
    const used = await invitedPerson(request, club, 'Pierwsza')
    const usedLink = expectFirstInvitation(used.email, clubName)
    const rows = await withClient(async (client) => {
      const result = await client.query<{ created_at: Date; expires_at: Date; revoked_at: Date | null }>(
        'select created_at, expires_at, revoked_at from people_invitation_links where person_id = $1',
        [used.personId],
      )
      return result.rows
    })
    expect(rows).toHaveLength(1)
    expect(rows[0].revoked_at).toBeNull()
    const lifetime = new Date(rows[0].expires_at).getTime() - new Date(rows[0].created_at).getTime()
    expect(Math.abs(lifetime - 7 * DAY_MS)).toBeLessThan(60_000)

    // 2. The link opens the club's invitation page and leads to the password setup; the account becomes active.
    await page.goto(pathOf(usedLink))
    await expect(page.getByTestId('invitation-page')).toHaveAttribute('data-state', 'valid')
    await expect(page.getByText(clubName).first()).toBeVisible()
    const started = await startLink(request, usedLink)
    expect(started.status, JSON.stringify(started.body)).toBe(200)
    expect(String(started.body?.url)).toContain('/reset/')
    await confirmPassword(request, String(started.body?.url))
    expect(await accountState(request, club, used.personId)).toBe('active')
    // A used link stops working once the account is active.
    expect((await startLink(request, usedLink)).status).toBe(410)

    // 3. A first link replaced by "Send the invitation again" stops working; the newest one works.
    const replaced = await invitedPerson(request, club, 'Zastapiona')
    const replacedLink = expectFirstInvitation(replaced.email, clubName)
    const resent = await call<{ sentAt?: string; warning?: string }>(
      request,
      'POST',
      `/api/people/persons/${replaced.personId}/account/invitation`,
      club.adminToken,
      { data: {} },
    )
    expect(resent.status, JSON.stringify(resent.body)).toBe(200)
    const mails = capturedTo([replaced.email])
    expect(mails).toHaveLength(2)
    const newest = mails[1].links.find((href) => /\/club\/i\/[A-Za-z0-9_-]{20,}$/.test(href))
    expect(newest, JSON.stringify(mails[1].links)).toBeTruthy()
    expect(newest).not.toBe(replacedLink)
    expect((await startLink(request, replacedLink)).status).toBe(410)
    const startedNewest = await startLink(request, String(newest))
    expect(startedNewest.status, JSON.stringify(startedNewest.body)).toBe(200)
    expect(await accountState(request, club, replaced.personId)).toBe('invited')
  } finally {
    await club.cleanup()
  }
})
