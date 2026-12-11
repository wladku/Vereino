import { expect, test, type Page } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import {
  at,
  clubAtAddress,
  codeOf,
  completeClubCode,
  invitationFor,
  linkThroughApi,
  memberWithPassword,
  membershipsOf,
  tokenIn,
  type ClubAtAddress,
} from '../_fixtures/account-links'
import { capturedCount, waitForCode } from '../_fixtures/auth'
import { prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { assignRole, birthDateTurning, calendarDate, createPerson, expectRoles, testEmailFor } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'

// TEST-GA12 (E39-S07, #1148; guardian account spec J-GA02, DD-GA11, REQ-GA06, REQ-GA07, D-054): the administrator P of
// clubs A and B, one account linked between them, finds the club switcher in A's admin panel top bar. It opens with
// the keyboard, marks A as the current club, passes axe in light and dark, and picking B leads through "Continue as …"
// and B's second factor to B's own `/backend`, without retyping the password. B's panel reads B's data only, A's audit
// log holds nothing of B, and B records the sign-in for its own user. A single-club administrator sees no switcher,
// and a switch into a club where the person is only a member lands on `/club` instead of a panel.
test.describe.configure({ mode: 'serial', timeout: 900_000 })

let app: ClubDomainApp
let clubA: ClubAtAddress
let clubB: ClubAtAddress
const cleanups: Array<() => Promise<void>> = []

test.beforeAll(async ({ request }) => {
  test.setTimeout(300_000)
  app = await startClubDomainApp({ VEREINO_ACCOUNT_LINKS: '1' })
  cleanups.push(() => app.stop())
  clubA = await clubAtAddress(request, app, 'ga12a')
  cleanups.push(() => clubA.club.cleanup())
  clubB = await clubAtAddress(request, app, 'ga12b')
  cleanups.push(() => clubB.club.cleanup())
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  for (const cleanup of cleanups.reverse()) await cleanup()
})

/** Types the password at `origin/login` and, when asked, the e-mailed second-factor code; waits until signed in. */
async function signInAt(page: Page, origin: string, email: string, password: string) {
  const since = capturedCount(email)
  await page.goto(`${origin}/login`)
  const form = page.locator('form[data-auth-ready="1"]')
  await expect(form).toBeVisible()
  await form.locator('input[name="email"]').fill(email)
  await form.locator('input[name="password"]').fill(password)
  await form.locator('input[name="password"]').press('Enter')
  await page.waitForURL((url) => !url.pathname.startsWith('/login') || url.pathname === '/login/second-factor')
  if (new URL(page.url()).pathname === '/login/second-factor') await typeSecondFactor(page, email, since)
}

async function typeSecondFactor(page: Page, email: string, since: number) {
  const field = page.getByTestId('second-factor-code')
  await field.fill(await waitForCode(email, since))
  await field.press('Enter')
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 30_000 })
}

/** Opens `origin/backend` and waits until the switcher has read `me` (so an absent switcher is a real answer). */
async function openPanel(page: Page, origin: string) {
  const me = page.waitForResponse((response) => {
    const url = new URL(response.url())
    return url.origin === origin && url.pathname === '/api/account_links/me'
  })
  await page.goto(`${origin}/backend`)
  expect((await me).status()).toBe(200)
}

/** The platform's sign-in record of a user: its live sessions and its last sign-in. */
async function signInRecordOf(userId: string): Promise<{ sessions: number; lastLoginAt: Date | null }> {
  return withClient(async (client) => {
    const sessions = await client.query('select id from sessions where user_id = $1 and deleted_at is null', [userId])
    const user = await client.query<{ last_login_at: Date | null }>('select last_login_at from users where id = $1', [
      userId,
    ])
    return { sessions: sessions.rows.length, lastLoginAt: user.rows[0]?.last_login_at ?? null }
  })
}

test('TEST-GA12 an administrator of two clubs switches between their admin panels; single-club staff see no switcher', async ({
  page,
  browser,
  request,
}, testInfo) => {
  // The config stores the System theme only on its own origin; store it on the club host too, or the dark scan
  // renders light (#1392, #1395).
  await prepareForAccessibilityScan(page)
  // P: administrator of A and B, one account linked between the clubs.
  const email = testEmailFor('Pola')
  const adminA = await memberWithPassword(request, clubA, email, 'Pola')
  const invitation = await invitationFor(request, clubB, email, 'Pola')
  const plain = await tokenIn(request, email, adminA.password, clubA.tenantId)
  expect((await linkThroughApi(request, clubA, clubB, invitation, plain.token)).status).toBe(200)
  const rows = await membershipsOf([adminA.userId, invitation.userId])
  const rowA = rows.find((row) => row.user_id === adminA.userId)
  const rowB = rows.find((row) => row.user_id === invitation.userId)
  expect(rowA && rowB).toBeTruthy()
  for (const [club, personId, userId] of [
    [clubA, adminA.personId, adminA.userId],
    [clubB, invitation.personId, invitation.userId],
  ] as const) {
    await assignRole(request, club.club.adminToken, { personId, role: 'club_admin', validFrom: calendarDate(0) })
    await expectRoles(request, club.club, userId, ['vereino_club_admin', 'vereino_member'])
  }
  // One marker person in each club: B's panel must read B's and never A's.
  const markerA = await createPerson(request, clubA.club.adminToken, {
    firstName: 'Ala',
    lastName: 'Znacznik',
    birthDate: birthDateTurning(30),
  })
  const markerB = await createPerson(request, clubB.club.adminToken, {
    firstName: 'Ola',
    lastName: 'Znacznik',
    birthDate: birthDateTurning(30),
  })
  const bBefore = await signInRecordOf(invitation.userId)

  // A's panel: the switcher, opened with the keyboard, A marked as current; axe-clean in light and dark.
  await signInAt(page, clubA.origin, email, adminA.password)
  await openPanel(page, clubA.origin)
  const trigger = page.getByTestId('club-switcher')
  await expect(trigger).toBeVisible()
  await trigger.focus()
  await page.keyboard.press('Enter')
  const list = page.getByTestId('club-switcher-list')
  await expect(list).toBeVisible()
  await expect(page.getByTestId(`club-switcher-club-${String(rowA?.id)}`)).toHaveAttribute('aria-current', 'true')
  await expect(page.getByTestId(`club-switcher-club-${String(rowB?.id)}`)).not.toHaveAttribute('aria-current')
  // The member app's "All clubs" link has no place in the panel.
  await expect(page.getByTestId('club-switcher-all')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(list).toBeHidden()
  await expect(trigger).toBeFocused()
  const violations = await scanInColorSchemes(
    page,
    testInfo,
    '/backend switcher',
    async () => {
      await page.getByTestId('club-switcher').click()
      await expect(page.getByTestId('club-switcher-list')).toBeVisible()
    },
    { platformBaseline: true },
  )
  expect(violations).toEqual({})
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await page.reload()

  // Picking B with the keyboard: B's "Continue as …", B's second factor (an administrator there), then B's panel.
  await page.getByTestId('club-switcher').click()
  const since = capturedCount(email)
  await page.getByTestId(`club-switcher-club-${String(rowB?.id)}`).focus()
  await page.keyboard.press('Enter')
  await page.waitForURL((url) => url.origin === clubB.origin && url.pathname.startsWith('/club/link/'))
  await page.getByTestId('account-link-continue-button').click()
  await page.waitForURL((url) => url.origin === clubB.origin && url.pathname === '/login/second-factor')
  await typeSecondFactor(page, email, since)
  await page.waitForURL((url) => url.origin === clubB.origin && url.pathname === '/backend')
  await openPanel(page, clubB.origin)
  await page.getByTestId('club-switcher').click()
  await expect(page.getByTestId(`club-switcher-club-${String(rowB?.id)}`)).toHaveAttribute('aria-current', 'true')
  await page.keyboard.press('Escape')

  // B's panel reads B's data only.
  const persons = await page.request.get(`${clubB.origin}/api/people/persons?pageSize=100`)
  expect(persons.status()).toBe(200)
  const personsText = await persons.text()
  expect(personsText).toContain(markerB)
  expect(personsText).not.toContain(markerA)
  expect(personsText).not.toContain(adminA.personId)

  // B records the switch as a sign-in of its own user; A's audit log holds nothing of B.
  const bAfter = await signInRecordOf(invitation.userId)
  expect(bAfter.sessions).toBeGreaterThan(bBefore.sessions)
  expect(bAfter.lastLoginAt).not.toBeNull()
  expect(bAfter.lastLoginAt?.getTime() ?? 0).toBeGreaterThan(bBefore.lastLoginAt?.getTime() ?? 0)
  const auditA = await at(request, 'GET', `${clubA.origin}/api/audit_logs/audit-logs/actions?pageSize=100`, {
    token: clubA.club.adminToken,
  })
  expect(auditA.status, JSON.stringify(auditA.body)).toBe(200)
  const auditText = JSON.stringify(auditA.body)
  for (const foreign of [clubB.tenantId, clubB.organizationId, invitation.userId, invitation.personId, markerB]) {
    expect(auditText).not.toContain(foreign)
  }

  // A single-club administrator of A: no switcher in the panel.
  const single = await memberWithPassword(request, clubA, testEmailFor('Sara'), 'Sara')
  await assignRole(request, clubA.club.adminToken, {
    personId: single.personId,
    role: 'club_admin',
    validFrom: calendarDate(0),
  })
  await expectRoles(request, clubA.club, single.userId, ['vereino_club_admin', 'vereino_member'])
  const other = await browser.newContext()
  try {
    const singlePage = await other.newPage()
    await signInAt(singlePage, clubA.origin, single.email, single.password)
    await openPanel(singlePage, clubA.origin)
    await expect(singlePage.getByRole('main')).toBeVisible()
    await expect(singlePage.getByTestId('club-switcher')).toHaveCount(0)
  } finally {
    await other.close()
  }
})

test('TEST-GA12 a panel switch into a club where the person is only a member lands on /club', async ({ request }) => {
  // M: a member of A and of B, one account; holds no staff role in B.
  const email = testEmailFor('Mira')
  const memberA = await memberWithPassword(request, clubA, email, 'Mira')
  const invitation = await invitationFor(request, clubB, email, 'Mira')
  const plain = await tokenIn(request, email, memberA.password, clubA.tenantId)
  expect((await linkThroughApi(request, clubA, clubB, invitation, plain.token)).status).toBe(200)
  const rowB = (await membershipsOf([memberA.userId, invitation.userId])).find(
    (row) => row.user_id === invitation.userId,
  )
  const token = (await tokenIn(request, email, memberA.password, clubA.tenantId)).token

  // A path outside `/club` and `/backend` is refused; `/backend` is accepted.
  const refused = await at(request, 'POST', `${clubA.origin}/api/account_links/handoffs`, {
    token,
    data: { targetMembershipId: rowB?.id, returnPath: '/api/auth/users' },
  })
  expect(refused.status, JSON.stringify(refused.body)).toBe(422)
  expect(refused.body?.code).toBe('return_path_invalid')
  const issued = await at<{ targetAddress: string }>(request, 'POST', `${clubA.origin}/api/account_links/handoffs`, {
    token,
    data: { targetMembershipId: rowB?.id, returnPath: '/backend' },
  })
  expect(issued.status, JSON.stringify(issued.body)).toBe(201)

  // B's own user holds no staff role in B: the redeem asks for B's code (DD-GA06), then sends it to the member app.
  const since = capturedCount(email)
  const redeemed = await at<{ token?: string; redirect?: string; secondFactor?: unknown }>(
    request,
    'POST',
    `${clubB.origin}/api/account_links/handoffs/redeem`,
    { data: { code: codeOf(String(issued.body?.targetAddress)) } },
  )
  expect(redeemed.status, JSON.stringify(redeemed.body)).toBe(200)
  expect(redeemed.body?.secondFactor).toBeTruthy()
  expect(redeemed.body?.redirect).toBe('/login/second-factor?step=club')
  const verified = await completeClubCode(request, clubB.origin, email, String(redeemed.body?.token), since)
  expect(verified.redirect).toBe('/club')
})
