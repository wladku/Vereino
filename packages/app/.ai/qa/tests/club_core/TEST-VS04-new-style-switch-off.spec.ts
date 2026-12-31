import { expect, test } from '@playwright/test'
import { memberAccount } from '../_fixtures/attendance'
import { birthDateTurning, createClub, createPerson, type Club } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { signInBrowser, signOutBrowser } from '../_fixtures/club-structure'
import { bodyFont, htmlScope, resolvedColour, rgbOf } from '../_fixtures/style-refresh'

// TEST-VS04 (new app style spec, phase 1, REQ-VS01, REQ-VS08; AC-VS01; #2162): the instance switch. A second app process
// on the same build and database runs without `VEREINO_STYLE_REFRESH` (and without a club domain, so it serves the club
// like the shared app): `/login`, `/club` and `/backend` carry no `vr` class and no `data-surface` on `<html>`, and the
// computed `--background` and `font-family` are the platform's (white, the system stack). The shared app (switch `all`)
// gives `/club` the member surface and `/backend` the panel surface.
test.describe.configure({ mode: 'serial', timeout: 600_000 })

const SYSTEM_STACK_START = 'ui-sans-serif'

let off: ClubDomainApp
let club: Club
const cleanups: Array<() => Promise<void>> = []

test.beforeAll(async ({ request }) => {
  test.setTimeout(300_000)
  off = await startClubDomainApp({ VEREINO_STYLE_REFRESH: '', VEREINO_CLUB_DOMAIN: '' })
  cleanups.push(() => off.stop())
  club = await createClub(request, 'test-vs04-switch-off')
  cleanups.push(() => club.cleanup())
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  for (const cleanup of cleanups.reverse()) await cleanup()
})

test('TEST-VS04 without the switch the pages render the platform values; with it the surfaces are scoped', async ({
  page,
  request,
}) => {
  page.setDefaultTimeout(30_000)
  const memberId = await createPerson(request, club.adminToken, {
    firstName: 'Ola',
    lastName: 'Nowak',
    birthDate: birthDateTurning(30),
  })
  const member = await memberAccount(request, club, memberId, 'test-vs04-member')

  // Off: the sign-in page, then the member's Today (the browser's session cookie is host-wide, so it reaches the
  // second process on another port).
  await page.goto(`${off.appUrl}/login`)
  await expect(page.locator('form[data-auth-ready="1"]')).toBeVisible()
  for (const path of ['/login', '/club']) {
    if (path === '/club') {
      await signInBrowser(page, request, club, member.userId, member.email)
      await page.goto(`${off.appUrl}/club`)
      await expect(page.getByTestId('club-header-bar')).toBeVisible()
      // The new look's drawing and shield stay hidden outside the scope.
      await expect(page.getByTestId('club-line-art')).toBeHidden()
      await expect(page.getByTestId('club-shield')).toBeHidden()
    }
    expect(await htmlScope(page), path).toMatchObject({ surface: null })
    expect((await htmlScope(page)).classes, path).not.toContain('vr')
    expect(await resolvedColour(page, 'var(--background)'), path).toBe(rgbOf('#ffffff'))
    expect((await bodyFont(page)).startsWith(SYSTEM_STACK_START), path).toBe(true)
  }
  // On: the shared app gives the same page the member surface.
  await page.goto('/club')
  await expect(page.getByTestId('club-header-bar')).toBeVisible()
  expect(await htmlScope(page)).toMatchObject({ surface: 'member' })
  expect((await bodyFont(page)).toLowerCase()).toContain('roboto')
  await signOutBrowser(page)

  // The panel: off keeps the platform values, on is the panel surface.
  await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
  await page.goto(`${off.appUrl}/backend`)
  await expect(page.locator('main').first()).toBeVisible()
  const panelOff = await htmlScope(page)
  expect(panelOff.surface).toBeNull()
  expect(panelOff.classes).not.toContain('vr')
  expect(await resolvedColour(page, 'var(--background)')).toBe(rgbOf('#ffffff'))
  expect((await bodyFont(page)).startsWith(SYSTEM_STACK_START)).toBe(true)
  await page.goto('/backend')
  await expect(page.locator('main').first()).toBeVisible()
  const panelOn = await htmlScope(page)
  expect(panelOn.surface).toBe('panel')
  expect(panelOn.classes).toContain('vr')
  expect(await resolvedColour(page, 'var(--background)')).toBe(rgbOf('#f2f4f7'))
  await signOutBrowser(page)
})
