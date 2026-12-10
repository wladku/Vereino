import { randomUUID } from 'node:crypto'
import { expect, test, type APIRequestContext } from '@playwright/test'
import { memberWithPassword, tokenIn, type ClubAccount, type ClubAtAddress } from '../_fixtures/account-links'
import { createClub, testEmailFor, type Club } from '../_fixtures/club'
import { confirmPassword } from '../_fixtures/invitation-links'
import { capturedEmails, type CapturedEmail } from '../_fixtures/members'
import { uiText } from '../_fixtures/ui-text'

// #1384 (TEST-M02 of the many clubs spec, the reset half: "each sign-in and reset reaches only that club's account";
// owner default on the issue, 2026-12-10): one e-mail holds an account in club A and in club B.
// - A reset for A (form `tenantId`) e-mails one link, for A's account; its new password opens A, not B, and B's own
//   password still works. A reset for B (the sign-in page's remembered tenant, `om_login_tenant`) does the same for B.
// - Without a club, and for a club that holds no account for the address, every account gets its own e-mail naming its
//   club: never one picked arbitrarily.
// - An unknown address gets the same `{ ok: true }` and no e-mail.
// - The reset page opened with `?tenant=` (where a club's address sends `/reset`) sends the request for that club.
test.describe.configure({ mode: 'serial', timeout: 300_000 })

const RESET_SUBJECT = uiText('auth.email.resetPassword.subject')
const CLUB_RESET_SUBJECT = uiText('foundation.passwordReset.subject')

let clubA: Club
let clubB: Club

/** The club in the shape the account fixtures take (no club address is needed on the shared app). */
function asClubAt(club: Club): ClubAtAddress {
  return { club, slug: '', origin: '', tenantId: club.tenant.tenantId, organizationId: club.tenant.organizationId }
}

/** One person with an account for the same e-mail in A and in B, each with its own password. */
async function inBothClubs(request: APIRequestContext, firstName: string): Promise<{ a: ClubAccount; b: ClubAccount }> {
  const email = testEmailFor(firstName)
  return {
    a: await memberWithPassword(request, asClubAt(clubA), email, firstName),
    b: await memberWithPassword(request, asClubAt(clubB), email, firstName),
  }
}

/** The reset e-mails of `email` that arrived after the first `before`, once `count` of them are there. */
async function resetMailsAfter(email: string, before: number, count: number): Promise<CapturedEmail[]> {
  const mails = () =>
    capturedEmails(email)
      .slice(before)
      .filter((mail) => RESET_SUBJECT.test(mail.subject))
  await expect.poll(() => mails().length, { timeout: 20_000, message: 'reset e-mails' }).toBe(count)
  // Nothing more comes: the request sent exactly `count`.
  await new Promise((resolve) => setTimeout(resolve, 1_000))
  expect(mails().length).toBe(count)
  return mails()
}

function resetLinkOf(mail: CapturedEmail): string {
  const link = mail.links.find((href) => href.includes('/reset/'))
  expect(link, JSON.stringify(mail)).toBeTruthy()
  return String(link)
}

function tenantOf(link: string): string | null {
  return new URL(link).searchParams.get('tenant')
}

test.beforeAll(async ({ request }) => {
  test.setTimeout(240_000)
  clubA = await createClub(request, 'issue-1384a')
  clubB = await createClub(request, 'issue-1384b')
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  await clubB.cleanup()
  await clubA.cleanup()
})

test('ISSUE-1384 a reset for one club changes only that club account', async ({ request }) => {
  const { a, b } = await inBothClubs(request, 'Resetka')
  const tenantA = clubA.tenant.tenantId
  const tenantB = clubB.tenant.tenantId

  // For A, named by the form.
  let before = capturedEmails(a.email).length
  const forA = await request.post('/api/auth/reset', { form: { email: a.email, tenantId: tenantA } })
  expect(forA.status(), await forA.text()).toBe(200)
  expect(await forA.json()).toEqual({ ok: true })
  const [mailA] = await resetMailsAfter(a.email, before, 1)
  expect(mailA.subject).toMatch(CLUB_RESET_SUBJECT)
  expect(tenantOf(resetLinkOf(mailA))).toBe(tenantA)
  const newA = await confirmPassword(request, resetLinkOf(mailA))
  expect((await tokenIn(request, a.email, newA, tenantA)).status).toBe(200)
  expect((await tokenIn(request, b.email, newA, tenantB)).status).not.toBe(200)
  expect((await tokenIn(request, b.email, b.password, tenantB)).status).toBe(200)

  // For B, from the sign-in page's remembered tenant.
  before = capturedEmails(a.email).length
  const forB = await request.post('/api/auth/reset', {
    form: { email: b.email },
    headers: { cookie: `om_login_tenant=${encodeURIComponent(tenantB)}` },
  })
  expect(forB.status(), await forB.text()).toBe(200)
  const [mailB] = await resetMailsAfter(b.email, before, 1)
  expect(tenantOf(resetLinkOf(mailB))).toBe(tenantB)
  expect(mailB.subject).not.toBe(mailA.subject)
  const newB = await confirmPassword(request, resetLinkOf(mailB))
  expect((await tokenIn(request, b.email, newB, tenantB)).status).toBe(200)
  expect((await tokenIn(request, a.email, newA, tenantA)).status).toBe(200)
  expect((await tokenIn(request, a.email, newB, tenantA)).status).not.toBe(200)
})

test('ISSUE-1384 without a club every account gets its own e-mail; an unknown address gets none', async ({
  request,
}) => {
  const { a } = await inBothClubs(request, 'Bezklubka')
  const tenants = [clubA.tenant.tenantId, clubB.tenant.tenantId].sort()

  const forms: Array<Record<string, string>> = [{ email: a.email }, { email: a.email, tenantId: randomUUID() }]
  for (const form of forms) {
    const before = capturedEmails(a.email).length
    const answer = await request.post('/api/auth/reset', { form })
    expect(answer.status(), await answer.text()).toBe(200)
    expect(await answer.json()).toEqual({ ok: true })
    const mails = await resetMailsAfter(a.email, before, 2)
    expect(mails.map((mail) => tenantOf(resetLinkOf(mail))).sort()).toEqual(tenants)
    for (const mail of mails) expect(mail.subject).toMatch(CLUB_RESET_SUBJECT)
    expect(mails[0].subject).not.toBe(mails[1].subject)
  }

  const unknown = `nobody-${randomUUID()}@example.org`
  const answer = await request.post('/api/auth/reset', { form: { email: unknown } })
  expect(answer.status()).toBe(200)
  expect(await answer.json()).toEqual({ ok: true })
  await new Promise((resolve) => setTimeout(resolve, 2_000))
  expect(capturedEmails(unknown)).toEqual([])
})

test('ISSUE-1384 the reset page opened for a club sends the request for that club', async ({ page }) => {
  const { b } = await inBothClubs(page.request, 'Stronka')
  const tenantB = clubB.tenant.tenantId
  const before = capturedEmails(b.email).length

  await page.goto(`/reset?tenant=${tenantB}`)
  const form = page.locator('form[data-auth-ready="1"]')
  await expect(form).toBeVisible()
  await form.locator('input[name="email"]').fill(b.email)
  await form.getByRole('button', { name: uiText('auth.sendResetLink', { exact: true }) }).click()
  await expect(page.getByText(uiText('auth.reset.sent'))).toBeVisible()

  const [mail] = await resetMailsAfter(b.email, before, 1)
  expect(tenantOf(resetLinkOf(mail))).toBe(tenantB)
})
