import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import {
  at,
  clubAtAddress,
  codeOf,
  invitationFor,
  linkThroughApi,
  memberWithPassword,
  membershipsOf,
  tokenIn,
  type ClubAtAddress,
} from '../_fixtures/account-links'
import { expectNoPageOverflow, scanInColorSchemes } from '../_fixtures/axe'
import { testEmailFor } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'

// TEST-GA02 (guardian account spec J-GA02, REQ-GA02, BR-GA6, AC-GA02; #1139): a linked guardian switches A → B → A
// from the header without signing in again; each address keeps its own session. A used code is refused (410), a code
// on another club's address answers like an unknown one (404), an expired code is refused (410), and reading the code
// for "Continue as …" spends nothing. `me` lists only the caller's own clubs; an unlinked member sees none.
test.describe.configure({ mode: 'serial', timeout: 600_000 })

let app: ClubDomainApp
let clubA: ClubAtAddress
let clubB: ClubAtAddress
const cleanups: Array<() => Promise<void>> = []

test.beforeAll(async ({ request }) => {
  test.setTimeout(300_000)
  app = await startClubDomainApp({ VEREINO_ACCOUNT_LINKS: '1' })
  cleanups.push(() => app.stop())
  clubA = await clubAtAddress(request, app, 'ga02a')
  cleanups.push(() => clubA.club.cleanup())
  clubB = await clubAtAddress(request, app, 'ga02b')
  cleanups.push(() => clubB.club.cleanup())
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  for (const cleanup of cleanups.reverse()) await cleanup()
})

test('TEST-GA02 a linked guardian switches clubs; used, foreign-host and expired codes are refused', async ({
  page,
  request,
}, testInfo) => {
  const email = testEmailFor('Anna')
  const guardian = await memberWithPassword(request, clubA, email, 'Anna')
  const invitation = await invitationFor(request, clubB, email, 'Anna')
  const aToken = (await tokenIn(request, email, guardian.password, clubA.tenantId)).token
  const linked = await linkThroughApi(request, clubA, clubB, invitation, aToken)
  expect(linked.status, JSON.stringify(linked.body)).toBe(200)
  const rows = await membershipsOf([guardian.userId, invitation.userId])
  const rowA = rows.find((row) => row.user_id === guardian.userId)
  const rowB = rows.find((row) => row.user_id === invitation.userId)
  expect(rowA && rowB).toBeTruthy()

  // `me` at A lists both clubs, A first; an unlinked member of A sees none.
  const me = await at<{ clubs: { membershipId: string; current: boolean; address: string | null }[] }>(
    request,
    'GET',
    `${clubA.origin}/api/account_links/me`,
    { token: aToken },
  )
  expect(me.status).toBe(200)
  expect(me.body?.clubs.map((club) => [club.membershipId, club.current, club.address])).toEqual([
    [rowA?.id, true, clubA.origin],
    [rowB?.id, false, clubB.origin],
  ])
  const other = await memberWithPassword(request, clubA, testEmailFor('Olek'), 'Olek')
  const otherToken = (await tokenIn(request, other.email, other.password, clubA.tenantId)).token
  expect((await at(request, 'GET', `${clubA.origin}/api/account_links/me`, { token: otherToken })).body).toEqual({
    clubs: [],
  })
  // The unlinked member cannot address G's B membership: like an unknown id.
  const foreign = await at(request, 'POST', `${clubA.origin}/api/account_links/handoffs`, {
    token: otherToken,
    data: { targetMembershipId: rowB?.id },
  })
  expect(foreign.status).toBe(404)
  expect(foreign.body?.code).toBe('membership_not_found')

  // A switch code: peek spends nothing, the wrong host answers 404, the redeem signs in at B, a replay is 410.
  const issue = () =>
    at<{ targetAddress: string }>(request, 'POST', `${clubA.origin}/api/account_links/handoffs`, {
      token: aToken,
      data: { targetMembershipId: rowB?.id },
    })
  const issued = await issue()
  expect(issued.status, JSON.stringify(issued.body)).toBe(201)
  const code = codeOf(String(issued.body?.targetAddress))
  for (let i = 0; i < 2; i += 1) {
    const peek = await at(
      request,
      'GET',
      `${clubB.origin}/api/account_links/handoffs/peek?code=${encodeURIComponent(code)}`,
    )
    expect(peek.status).toBe(200)
    expect(peek.body).toMatchObject({ purpose: 'switch', firstName: 'Anna' })
  }
  const wrongHost = await at(request, 'POST', `${clubA.origin}/api/account_links/handoffs/redeem`, { data: { code } })
  expect(wrongHost.status).toBe(404)
  const redeemed = await at(request, 'POST', `${clubB.origin}/api/account_links/handoffs/redeem`, { data: { code } })
  expect(redeemed.status, JSON.stringify(redeemed.body)).toBe(200)
  expect(redeemed.headers['set-cookie'] ?? '').toContain('auth_token=')
  const replay = await at(request, 'POST', `${clubB.origin}/api/account_links/handoffs/redeem`, { data: { code } })
  expect(replay.status).toBe(410)

  // An expired code (moved into the past in the database) is refused.
  const late = await issue()
  await withClient((client) =>
    client.query(
      `update account_links_handoffs set expires_at = now() - interval '1 minute'
        where tenant_id = $1 and purpose = 'switch' and used_at is null`,
      [clubB.tenantId],
    ),
  )
  const expired = await at(request, 'POST', `${clubB.origin}/api/account_links/handoffs/redeem`, {
    data: { code: codeOf(String(late.body?.targetAddress)) },
  })
  expect(expired.status).toBe(410)

  // In the browser at 375 px: sign in at A, switch to B from the header, continue, then back to A.
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(`${clubA.origin}/login`)
  const form = page.locator('form[data-auth-ready="1"]')
  await expect(form).toBeVisible()
  await form.locator('input[name="email"]').fill(email)
  await form.locator('input[name="password"]').fill(guardian.password)
  await form.locator('input[name="password"]').press('Enter')
  await page.waitForURL((url) => !url.pathname.startsWith('/login'))
  await page.goto(`${clubA.origin}/club`)
  await page.getByTestId('club-switcher').click()
  await expect(page.getByTestId('club-switcher-list')).toBeVisible()
  await expectNoPageOverflow(page, 375)
  const violations = await scanInColorSchemes(page, testInfo, 'club switcher', async () => {
    await expect(page.getByTestId('club-switcher')).toBeVisible()
  })
  expect(violations).toEqual({})
  await page.getByTestId('club-switcher').click()
  await page.getByTestId(`club-switcher-club-${String(rowB?.id)}`).click()
  await page.waitForURL((url) => url.origin === clubB.origin && url.pathname.startsWith('/club/link/'))
  await page.getByTestId('account-link-continue-button').click()
  await page.waitForURL((url) => url.origin === clubB.origin && url.pathname === '/club')
  await page.getByTestId('club-switcher').click()
  await page.getByTestId(`club-switcher-club-${String(rowA?.id)}`).click()
  await page.waitForURL((url) => url.origin === clubA.origin && url.pathname.startsWith('/club/link/'))
  await page.getByTestId('account-link-continue-button').click()
  await page.waitForURL((url) => url.origin === clubA.origin && url.pathname === '/club')

  // Each address holds its own session; no cookie of B is set for A's host.
  const cookiesA = (await page.context().cookies(clubA.origin)).filter((cookie) => cookie.name === 'auth_token')
  const cookiesB = (await page.context().cookies(clubB.origin)).filter((cookie) => cookie.name === 'auth_token')
  expect(cookiesA).toHaveLength(1)
  expect(cookiesB).toHaveLength(1)
  expect(cookiesA[0].domain).toBe(`${clubA.slug}.localhost`)
  expect(cookiesB[0].domain).toBe(`${clubB.slug}.localhost`)
  expect(cookiesA[0].value).not.toBe(cookiesB[0].value)
})
