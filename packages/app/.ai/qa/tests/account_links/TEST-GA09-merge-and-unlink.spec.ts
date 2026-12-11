import { expect, test, type Page } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import {
  at,
  clubAtAddress,
  codeOf,
  memberWithPassword,
  membershipsOf,
  passwordHashOf,
  tokenIn,
  type ClubAtAddress,
} from '../_fixtures/account-links'
import { capturedCodes, capturedCount, capturedSubjects, completeSecondFactor } from '../_fixtures/auth'
import { assignRole, calendarDate, testEmailFor } from '../_fixtures/club'
import { updateClubSettings } from '../_fixtures/members'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { uiTextIn } from '../_fixtures/ui-text'

// TEST-GA09 (guardian account spec J-GA05, J-GA06, BR-GA4, BR-GA10, DD-GA10, REQ-GA05, AC-GA05; #1142): one person
// holds accounts in clubs A and B with two different e-mail addresses. On the phone (375 px) they start the merge on
// B's profile, sign in at A, enter the two e-mailed codes (one wrong entry first) and end with one account: both rows
// share it and B's account takes A's password hash. A linked account cannot start another merge; an unlink needs the
// row's version and refuses another club's id. Unlinking from A's profile removes the link and the last row, and each
// club account stays usable with its password. A second person's request locks after five wrong codes, also for a new
// request. A merge that raises the joining account's strictest role (BR-GA7: a treasurer at A, a guardian at B) ends
// B's sessions at once and leaves A's, whose rule it does not raise (#1183). The profile section in both locales (the club's default locale), light and dark, without a blocking axe
// violation.
test.describe.configure({ mode: 'serial', timeout: 600_000 })

let app: ClubDomainApp
let clubA: ClubAtAddress
let clubB: ClubAtAddress
const cleanups: Array<() => Promise<void>> = []

test.beforeAll(async ({ request }) => {
  test.setTimeout(300_000)
  app = await startClubDomainApp({ VEREINO_ACCOUNT_LINKS: '1' })
  cleanups.push(() => app.stop())
  clubA = await clubAtAddress(request, app, 'ga09a')
  cleanups.push(() => clubA.club.cleanup())
  clubB = await clubAtAddress(request, app, 'ga09b')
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

/** The newest merge code e-mailed to `email` after `since`. */
async function newestCode(email: string, since: number): Promise<string> {
  let code = ''
  await expect
    .poll(
      () => {
        code = capturedCodes(email, since)[0] ?? ''
        return code
      },
      { timeout: 30_000 },
    )
    .not.toBe('')
  return code
}

/** A six-digit code that is surely not `code`. */
function wrongCode(code: string): string {
  return `${code.slice(0, 5)}${String((Number(code[5]) + 1) % 10)}`
}

type Me = { clubs: { membershipId: string; name: string; current: boolean; updatedAt: string }[] }

test('TEST-GA09 two existing accounts merge after both e-mail codes; unlinking leaves both usable', async ({
  page,
  request,
}, testInfo) => {
  // The config stores the System theme only on its own origin; store it on the club host too, or the dark scan
  // renders light (#1392, #1395).
  await prepareForAccessibilityScan(page)
  const emailA = testEmailFor('Bartek')
  const emailB = testEmailFor('Bartosz')
  const accountA = await memberWithPassword(request, clubA, emailA, 'Bartek')
  const accountB = await memberWithPassword(request, clubB, emailB, 'Bartek')

  // On B's profile at 375 px: the section says the account is in this club only and offers the merge.
  await page.setViewportSize({ width: 375, height: 812 })
  await signInAt(page, clubB, emailB, accountB.password)
  await page.goto(`${clubB.origin}/club/profile`)
  const section = page.getByTestId('club-profile-accounts')
  await expect(section.getByTestId('club-profile-accounts-single')).toBeVisible()
  await section.getByTestId('club-profile-accounts-address').fill(clubA.slug)
  await section.getByTestId('club-profile-accounts-merge').click()
  await page.waitForURL((url) => url.origin === clubA.origin && url.pathname.startsWith('/club/link/'))
  const mergeAddress = page.url()

  // At A, signed out: the page asks to sign in to A first; after signing in, it offers to send the codes.
  await expect(page.getByTestId('account-link-merge-confirm')).toBeVisible()
  await expect(page.getByTestId('account-link-sign-in-first')).toBeVisible()
  await signInAt(page, clubA, emailA, accountA.password)
  await page.goto(mergeAddress)
  await expect(page.getByTestId('account-link-sign-in-first')).toHaveCount(0)
  await expectNoPageOverflow(page, 375)
  const sinceA = capturedCount(emailA)
  const sinceB = capturedCount(emailB)
  await page.getByTestId('account-link-merge-start').click()
  const codesForm = page.getByTestId('account-link-merge-codes')
  await expect(codesForm).toBeVisible()
  const codeA = await newestCode(emailA, sinceA)
  const codeB = await newestCode(emailB, sinceB)

  // One wrong entry is counted and leaves four attempts.
  await page.getByTestId('account-link-code-receiving').fill(codeA)
  await page.getByTestId('account-link-code-joining').fill(wrongCode(codeB))
  await page.getByTestId('account-link-merge-submit').click()
  await expect(page.getByTestId('account-link-code-wrong')).toBeVisible()
  await expect(page.getByTestId('account-link-code-wrong')).toContainText('4')
  await page.getByTestId('account-link-code-joining').fill(codeB)
  await page.getByTestId('account-link-merge-submit').click()
  await expect(page.getByTestId('account-link-merged')).toBeVisible()

  // One account, two rows; B's account took A's password hash; both addresses got the confirmation.
  const rows = await membershipsOf([accountA.userId, accountB.userId])
  expect(rows.map((row) => [row.user_id, row.linked_via])).toEqual([
    [accountA.userId, 'origin'],
    [accountB.userId, 'merge'],
  ])
  expect(rows[0].account_id).toBe(rows[1].account_id)
  expect(await passwordHashOf(accountB.userId)).toBe(await passwordHashOf(accountA.userId))
  expect((await tokenIn(request, emailB, accountA.password, clubB.tenantId)).status).toBe(200)
  expect((await tokenIn(request, emailB, accountB.password, clubB.tenantId)).status).not.toBe(200)
  const mergedSubjects = [
    uiTextIn('en', 'account_links.mail.merged.subject'),
    uiTextIn('pl', 'account_links.mail.merged.subject'),
  ]
  for (const email of [emailA, emailB]) {
    await expect
      .poll(() => capturedSubjects(email).some((subject) => mergedSubjects.includes(subject)), { timeout: 30_000 })
      .toBe(true)
  }

  // A linked account cannot start another merge (unlink first).
  const bToken = (await tokenIn(request, emailB, accountA.password, clubB.tenantId)).token
  const again = await at(request, 'POST', `${clubB.origin}/api/account_links/merges`, {
    token: bToken,
    data: { receivingSlug: clubA.slug },
  })
  expect(again.status, JSON.stringify(again.body)).toBe(409)
  expect(again.body?.code).toBe('already_linked')

  // An unlink needs the row's version, and another club's id answers like an unknown one.
  const aToken = (await tokenIn(request, emailA, accountA.password, clubA.tenantId)).token
  const me = await at<Me>(request, 'GET', `${clubA.origin}/api/account_links/me`, { token: aToken })
  expect(me.status).toBe(200)
  const other = me.body?.clubs.find((club) => !club.current)
  expect(other).toBeTruthy()
  const stale = await request.fetch(`${clubA.origin}/api/account_links/memberships/${String(other?.membershipId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${aToken}`, 'Content-Type': 'application/json' },
    data: { updatedAt: '2000-01-01T00:00:00.000Z' },
  })
  expect(stale.status()).toBe(409)
  const foreign = await request.fetch(`${clubA.origin}/api/account_links/memberships/${accountB.userId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${aToken}`, 'Content-Type': 'application/json' },
    data: { updatedAt: String(other?.updatedAt) },
  })
  expect(foreign.status()).toBe(404)
  expect((await membershipsOf([accountA.userId, accountB.userId])).length).toBe(2)

  // A's profile lists B, in both locales, light and dark, without a blocking violation.
  for (const locale of ['en', 'pl'] as const) {
    // The member shell speaks the club's default locale (the person has no preferred one).
    expect((await updateClubSettings(request, clubA.club.adminToken, { defaultLocale: locale })).status).toBe(200)
    await page.context().addCookies([{ name: 'locale', value: locale, url: clubA.origin }])
    await page.goto(`${clubA.origin}/club/profile`)
    await expect(page.locator('html')).toHaveAttribute('lang', locale)
    const list = page.getByTestId('club-profile-accounts-club')
    await expect(list).toHaveCount(1)
    await expect(list).toContainText(String(other?.name))
    await expect(page.getByTestId('club-profile-accounts')).toContainText(
      uiTextIn(locale, 'account_links.profile.title'),
    )
    await expectNoPageOverflow(page, 375)
    const violations = await scanInColorSchemes(page, testInfo, `profile accounts ${locale}`, async () => {
      await expect(page.getByTestId('club-profile-accounts-club')).toHaveCount(1)
    })
    expect(violations).toEqual({})
  }

  // Unlinking B from A's profile (pl) removes the link and the last row; each account keeps its password.
  await page.getByTestId('club-profile-accounts-unlink').click()
  const confirm = page.getByRole('alertdialog')
  await expect(confirm).toBeVisible()
  await confirm
    .getByRole('button', { name: uiTextIn('pl', 'account_links.profile.unlinkConfirm'), exact: true })
    .click()
  await expect(page.getByTestId('club-profile-accounts-single')).toBeVisible()
  await expect(page.getByTestId('club-profile-accounts-message')).toHaveText(
    uiTextIn('pl', 'account_links.profile.unlinked'),
  )
  expect(await membershipsOf([accountA.userId, accountB.userId])).toEqual([])
  expect((await tokenIn(request, emailA, accountA.password, clubA.tenantId)).status).toBe(200)
  expect((await tokenIn(request, emailB, accountA.password, clubB.tenantId)).status).toBe(200)
})

test('TEST-GA09 five wrong codes lock the merge request, also for a new request', async ({ request }) => {
  const emailA = testEmailFor('Celina')
  const emailB = testEmailFor('Cecylia')
  const accountA = await memberWithPassword(request, clubA, emailA, 'Celina')
  const accountB = await memberWithPassword(request, clubB, emailB, 'Celina')
  const aToken = (await tokenIn(request, emailA, accountA.password, clubA.tenantId)).token
  const bToken = (await tokenIn(request, emailB, accountB.password, clubB.tenantId)).token

  // An address that names no club is refused at B.
  const unknown = await at(request, 'POST', `${clubB.origin}/api/account_links/merges`, {
    token: bToken,
    data: { receivingSlug: `qa-none-${clubA.slug}` },
  })
  expect(unknown.status).toBe(404)
  expect(unknown.body?.code).toBe('merge_address_unknown')

  const open = async () => {
    const started = await at<{ targetAddress: string }>(request, 'POST', `${clubB.origin}/api/account_links/merges`, {
      token: bToken,
      data: { receivingSlug: `${clubA.slug}.${app.domain}` },
    })
    expect(started.status, JSON.stringify(started.body)).toBe(201)
    expect(String(started.body?.targetAddress)).toContain(`${clubA.origin}/club/link/`)
    const code = codeOf(String(started.body?.targetAddress))
    // The merge code works only on A's address.
    const elsewhere = await at(request, 'POST', `${clubB.origin}/api/account_links/merges/requests`, {
      token: bToken,
      data: { code },
    })
    expect(elsewhere.status).toBe(404)
    return at<{ receivingEmailHint: string; joiningEmailHint: string }>(
      request,
      'POST',
      `${clubA.origin}/api/account_links/merges/requests`,
      { token: aToken, data: { code } },
    )
  }

  const sinceA = capturedCount(emailA)
  const sinceB = capturedCount(emailB)
  const opened = await open()
  expect(opened.status, JSON.stringify(opened.body)).toBe(201)
  expect(opened.body?.receivingEmailHint).toContain('•••@')
  const codeA = await newestCode(emailA, sinceA)
  const codeB = await newestCode(emailB, sinceB)
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const answer = await at<{ remaining?: number }>(
      request,
      'POST',
      `${clubA.origin}/api/account_links/merges/confirm`,
      {
        token: aToken,
        data: { codeReceiving: codeA, codeJoining: wrongCode(codeB) },
      },
    )
    if (attempt < 5) {
      expect(answer.status, JSON.stringify(answer.body)).toBe(400)
      expect(answer.body?.code).toBe('merge_code_wrong')
      expect(answer.body?.remaining).toBe(5 - attempt)
    } else {
      expect(answer.status, JSON.stringify(answer.body)).toBe(429)
      expect(answer.body?.code).toBe('merge_locked')
    }
  }
  // The right codes no longer help, and a new request is refused for 15 minutes.
  const late = await at(request, 'POST', `${clubA.origin}/api/account_links/merges/confirm`, {
    token: aToken,
    data: { codeReceiving: codeA, codeJoining: codeB },
  })
  expect(late.status).toBe(429)
  expect(late.body?.code).toBe('merge_locked')
  const reopened = await open()
  expect(reopened.status, JSON.stringify(reopened.body)).toBe(429)
  expect(reopened.body?.code).toBe('merge_locked')
  expect(await membershipsOf([accountA.userId, accountB.userId])).toEqual([])
  expect(await passwordHashOf(accountB.userId)).not.toBe(await passwordHashOf(accountA.userId))
})

/** The live sessions of a user. */
async function sessionCount(userId: string): Promise<number> {
  return withClient(async (client) => {
    const result = await client.query('select id from sessions where user_id = $1 and deleted_at is null', [userId])
    return result.rows.length
  })
}

test('TEST-GA09 a merge that raises the strictest role ends the sessions it makes stricter at once', async ({
  request,
}) => {
  const emailA = testEmailFor('Dorota')
  const emailB = testEmailFor('Dominika')
  const accountA = await memberWithPassword(request, clubA, emailA, 'Dorota')
  const accountB = await memberWithPassword(request, clubB, emailB, 'Dorota')
  // A is the treasurer of club A (second factor, staff session); B is only a guardian in club B.
  await assignRole(request, clubA.club.adminToken, {
    personId: accountA.personId,
    role: 'treasurer',
    validFrom: calendarDate(0),
  })
  const sinceFactor = capturedCount(emailA)
  const challenged = await tokenIn(request, emailA, accountA.password, clubA.tenantId)
  expect(challenged.challenge).toBe(true)
  const aToken = await completeSecondFactor(request, emailA, challenged.token, sinceFactor)
  const bSignIn = await tokenIn(request, emailB, accountB.password, clubB.tenantId)
  expect(bSignIn.challenge).toBe(false)
  const bToken = bSignIn.token
  expect(await sessionCount(accountB.userId)).toBeGreaterThan(0)
  const aSessions = await sessionCount(accountA.userId)
  expect(aSessions).toBeGreaterThan(0)

  const started = await at<{ targetAddress: string }>(request, 'POST', `${clubB.origin}/api/account_links/merges`, {
    token: bToken,
    data: { receivingSlug: clubA.slug },
  })
  expect(started.status, JSON.stringify(started.body)).toBe(201)
  const sinceA = capturedCount(emailA)
  const sinceB = capturedCount(emailB)
  const opened = await at(request, 'POST', `${clubA.origin}/api/account_links/merges/requests`, {
    token: aToken,
    data: { code: codeOf(String(started.body?.targetAddress)) },
  })
  expect(opened.status, JSON.stringify(opened.body)).toBe(201)
  const confirmed = await at(request, 'POST', `${clubA.origin}/api/account_links/merges/confirm`, {
    token: aToken,
    data: { codeReceiving: await newestCode(emailA, sinceA), codeJoining: await newestCode(emailB, sinceB) },
  })
  expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200)
  expect((await membershipsOf([accountA.userId, accountB.userId])).length).toBe(2)

  // B's rule became stricter: its sessions ended with the merge. A's rule did not change: its sessions stay.
  expect(await sessionCount(accountB.userId)).toBe(0)
  expect(await sessionCount(accountA.userId)).toBe(aSessions)
  const bAfter = await at(request, 'GET', `${clubB.origin}/api/account_links/me`, { token: bToken })
  expect(bAfter.status).toBe(401)
  const aAfter = await at(request, 'GET', `${clubA.origin}/api/account_links/me`, { token: aToken })
  expect(aAfter.status).toBe(200)
  // Signing in at B now asks for the second factor.
  expect((await tokenIn(request, emailB, accountA.password, clubB.tenantId)).challenge).toBe(true)
})
