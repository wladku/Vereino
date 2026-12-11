import { expect, test, type Page } from '@playwright/test'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import {
  at,
  clubAtAddress,
  codeOf,
  enterClubCodeOnPage,
  invitationFor,
  memberWithPassword,
  membershipsOf,
  passwordHashOf,
  tokenIn,
  type ClubAtAddress,
} from '../_fixtures/account-links'
import { capturedCount } from '../_fixtures/auth'
import { testEmailFor } from '../_fixtures/club'
import { capturedEmails } from '../_fixtures/members'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { uiTextIn } from '../_fixtures/ui-text'

// TEST-GA01 (guardian account spec J-GA01, REQ-GA01, AC-GA01; #1139): a guardian of club A, invited by club B with the
// same e-mail, links B from B's invitation page on the phone (375 px): types A's address, signs in at A, confirms,
// continues at B and lands on B's member pages. B's invited account then holds A's password hash, both rows share one
// account, and the invitation token never reached A's address. An invitation for a different e-mail is refused at A
// and writes nothing; an unknown club address is refused at B. Both locales, light and dark, without a blocking axe
// violation. A second app process runs with the club domain and `VEREINO_ACCOUNT_LINKS=1`.
test.describe.configure({ mode: 'serial', timeout: 600_000 })

let app: ClubDomainApp
let clubA: ClubAtAddress
let clubB: ClubAtAddress
const cleanups: Array<() => Promise<void>> = []

/** The "account linked" e-mails (#1220) captured for `email`, in either locale. */
function linkedMails(email: string, clubName: string) {
  const subjects = (['en', 'pl'] as const).map((locale) =>
    uiTextIn(locale, 'account_links.mail.linked.subject').replace('{club}', clubName),
  )
  return capturedEmails(email).filter((mail) => subjects.includes(mail.subject))
}

test.beforeAll(async ({ request }) => {
  test.setTimeout(300_000)
  app = await startClubDomainApp({ VEREINO_ACCOUNT_LINKS: '1' })
  cleanups.push(() => app.stop())
  clubA = await clubAtAddress(request, app, 'ga01a')
  cleanups.push(() => clubA.club.cleanup())
  clubB = await clubAtAddress(request, app, 'ga01b')
  cleanups.push(() => clubB.club.cleanup())
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  for (const cleanup of cleanups.reverse()) await cleanup()
})

async function signInAt(page: Page, club: ClubAtAddress, email: string, password: string) {
  await page.goto(`${club.origin}/login`)
  const form = page.locator('form[data-auth-ready="1"]')
  await expect(form).toBeVisible()
  await form.locator('input[name="email"]').fill(email)
  await form.locator('input[name="password"]').fill(password)
  const answer = page.waitForResponse((response) => response.url().endsWith('/api/auth/login'))
  await form.locator('input[name="password"]').press('Enter')
  expect((await answer).status()).toBe(200)
  await page.waitForURL((url) => !url.pathname.startsWith('/login'))
}

test('TEST-GA01 a guardian links a second club by its invitation and keeps one password', async ({
  page,
  request,
}, testInfo) => {
  // The config stores the System theme only on its own origin; store it on the club host too, or the dark scan
  // renders light (#1392, #1395).
  await prepareForAccessibilityScan(page)
  const email = testEmailFor('Anna')
  const guardian = await memberWithPassword(request, clubA, email, 'Anna')
  const invitation = await invitationFor(request, clubB, email, 'Anna')

  // Every request the browser sends to A's address, to prove the invitation token never goes there.
  const toA: string[] = []
  page.on('request', (sent) => {
    if (sent.url().startsWith(clubA.origin)) toA.push(`${sent.url()} ${sent.postData() ?? ''}`)
  })

  await page.setViewportSize({ width: 375, height: 812 })
  await signInAt(page, clubA, email, guardian.password)

  // B's invitation page offers "I already have an account in another club".
  await page.goto(invitation.url)
  await page.getByTestId('account-link-open').click()
  await page.getByTestId('account-link-address').fill(clubA.slug)
  await page.getByTestId('account-link-continue').click()
  await page.waitForURL((url) => url.origin === clubA.origin && url.pathname.startsWith('/club/link/'))

  // At A, signed in: the top bar names A, the confirmation names A and B and carries the information text (QA of #1146).
  const requestAddress = page.url()
  const confirm = page.getByTestId('account-link-confirm')
  await expect(confirm).toBeVisible()
  await expect(page.getByTestId('account-link-information')).toBeVisible()
  const peekAtA = await page.request.get(
    `${clubA.origin}/api/account_links/handoffs/peek?code=${encodeURIComponent(codeOf(requestAddress))}`,
  )
  expect(peekAtA.status()).toBe(200)
  const names = (await peekAtA.json()) as { clubName: string; hostClubName: string; signedIn: boolean }
  expect(names.signedIn).toBe(true)
  expect(names.hostClubName).not.toBe(names.clubName)
  await expect(page.getByTestId('account-link-club')).toHaveText(names.hostClubName)
  await expect(confirm.getByRole('heading')).toContainText(names.hostClubName)
  await expect(confirm.getByRole('heading')).toContainText(names.clubName)
  await expect(page.getByTestId('account-link-sign-in-first')).toHaveCount(0)
  await expectNoPageOverflow(page, 375)
  await page.getByTestId('account-link-confirm-button').click()
  await page.waitForURL((url) => url.origin === clubB.origin && url.pathname.startsWith('/club/link/'))

  // At B: "Continue as Anna", then the code e-mailed to B's account (DD-GA06), signs the person in as B's own account.
  const continuePanel = page.getByTestId('account-link-continue')
  await expect(continuePanel).toHaveAttribute('data-purpose', 'link')
  await expect(continuePanel).toContainText('Anna')
  // The shared-password sentence names the club the password comes from (QA of #1146, finding 4).
  await expect(continuePanel).toContainText(names.hostClubName)
  const since = capturedCount(email)
  await page.getByTestId('account-link-continue-button').click()
  await enterClubCodeOnPage(page, clubB.origin, email, since)
  await page.waitForURL((url) => url.origin === clubB.origin && url.pathname.startsWith('/club'))
  await expect(page.getByTestId('club-name')).toBeVisible()

  // One account, two rows; B's account uses A's password hash; the token never went to A.
  const rows = await membershipsOf([guardian.userId, invitation.userId])
  expect(rows.map((row) => [row.user_id, row.linked_via])).toEqual([
    [guardian.userId, 'origin'],
    [invitation.userId, 'invitation'],
  ])
  expect(rows[0].account_id).toBe(rows[1].account_id)
  expect(await passwordHashOf(invitation.userId)).toBe(await passwordHashOf(guardian.userId))
  expect(toA.some((entry) => entry.includes(invitation.token))).toBe(false)
  // B's sign-in accepts the same password.
  expect((await tokenIn(request, email, guardian.password, clubB.tenantId)).status).toBe(200)
  // Exactly one "account linked" e-mail, naming B (the club joined) and A, with no code or token in it (#1220).
  await expect.poll(() => linkedMails(email, names.clubName).length, { timeout: 30_000 }).toBe(1)
  const linkedMail = linkedMails(email, names.clubName)[0]
  expect(linkedMail.text).toContain(names.clubName)
  expect(linkedMail.text).toContain(names.hostClubName)
  expect(linkedMail.text).not.toContain(invitation.token)

  // A different e-mail: refused at A, nothing written.
  const otherInvitation = await invitationFor(request, clubB, testEmailFor('Basia'), 'Basia')
  const started = await at<{ targetAddress: string }>(
    request,
    'POST',
    `${clubB.origin}/api/account_links/link-requests`,
    {
      data: { invitationToken: otherInvitation.token, originSlug: `${clubA.slug}.${app.domain}` },
    },
  )
  expect(started.status).toBe(201)
  const aToken = (await tokenIn(request, email, guardian.password, clubA.tenantId)).token
  const mismatch = await at(request, 'POST', `${clubA.origin}/api/account_links/link-confirmations`, {
    token: aToken,
    data: { code: codeOf(String(started.body?.targetAddress)) },
  })
  expect(mismatch.status).toBe(403)
  expect(mismatch.body?.code).toBe('email_mismatch')
  expect(await membershipsOf([otherInvitation.userId])).toEqual([])
  expect(await passwordHashOf(otherInvitation.userId)).toBeNull()
  // A refused link sends no "account linked" e-mail, and the done one is not repeated.
  expect(linkedMails(testEmailFor('Basia'), names.clubName)).toEqual([])
  expect(linkedMails(email, names.clubName)).toHaveLength(1)

  // Signed out at A, the confirmation says to sign in to A first and names both clubs (QA of #1146, finding 2).
  const anonymousPeek = await at<{ signedIn: boolean; hostClubName: string }>(
    request,
    'GET',
    `${clubA.origin}/api/account_links/handoffs/peek?code=${encodeURIComponent(codeOf(String(started.body?.targetAddress)))}`,
  )
  expect(anonymousPeek.status).toBe(200)
  expect(anonymousPeek.body).toMatchObject({ signedIn: false, hostClubName: names.hostClubName })
  await page.context().clearCookies()
  await page.goto(String(started.body?.targetAddress))
  const signInFirst = page.getByTestId('account-link-sign-in-first')
  await expect(signInFirst).toContainText(names.hostClubName)
  await expect(signInFirst).toContainText(names.clubName)
  await expect(page.getByTestId('account-link-club')).toHaveText(names.hostClubName)
  // A spent link-request code shows "This link has expired" with a way back (QA of #1146, finding 7).
  await page.goto(requestAddress)
  await expect(page.getByTestId('account-link-failure')).toHaveAttribute('data-failure', 'expired')
  await expect(page.getByTestId('account-link-back')).toBeVisible()

  // An unknown club address and an unknown invitation answer alike at B.
  for (const data of [
    { invitationToken: otherInvitation.token, originSlug: `qa-none-${clubA.slug}` },
    { invitationToken: 'x'.repeat(40), originSlug: clubA.slug },
  ]) {
    const refused = await at(request, 'POST', `${clubB.origin}/api/account_links/link-requests`, { data })
    expect(refused.status).toBe(404)
    expect(refused.body?.code).toBe('link_request_invalid')
  }

  // The offer and the confirmation in both locales, light and dark, without a blocking violation.
  const third = await invitationFor(request, clubB, testEmailFor('Celina'), 'Celina')
  for (const locale of ['en', 'pl'] as const) {
    const switched = await page.request.post(`${clubB.origin}/api/auth/locale`, { data: { locale } })
    expect(switched.ok()).toBe(true)
    await page.goto(third.url)
    await expect(page.getByTestId('account-link-open')).toHaveText(uiTextIn(locale, 'account_links.invitation.open'))
    await page.getByTestId('account-link-open').click()
    await expectNoPageOverflow(page, 375)
    const violations = await scanInColorSchemes(page, testInfo, `invitation link offer ${locale}`, async () => {
      // The scan may reload the page: open the offer again when it is closed.
      const address = page.getByTestId('account-link-address')
      if (!(await address.isVisible())) await page.getByTestId('account-link-open').click()
      await expect(address).toBeVisible()
    })
    await expect(page.getByTestId('account-link-address-hint')).toHaveText(
      uiTextIn(locale, 'account_links.invitation.addressHint'),
    )
    expect(violations).toEqual({})
  }
})
