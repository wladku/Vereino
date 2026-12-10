import fs from 'node:fs'
import path from 'node:path'
import { expect, test, type APIRequestContext, type Page, type TestInfo } from '@playwright/test'
import {
  expectNoPageOverflow,
  prepareForAccessibilityScan,
  scanBlockingViolations,
  switchColorScheme,
} from '../_fixtures/axe'
import { createClub, testEmailFor, uniqueSuffix } from '../_fixtures/club'
import { create as createStructure, signInBrowser, switchBrowserUser } from '../_fixtures/club-structure'
import { dutiesClubFor, signUp, slotOn } from '../_fixtures/duties'
import { signedInStaff } from '../_fixtures/groups'
import { updateClubSettings } from '../_fixtures/members'
import { confirmedEntry, openEventWithSignup, teamEntry } from '../_fixtures/open-events'
import { undersizedTargets } from '../_fixtures/touch-targets'
import { mockPush, newDevice, pushClubFor, startPushStub } from '../_fixtures/web-push'
import {
  clubAtAddress,
  clubFamily,
  invitationFor,
  linkThroughApi,
  memberWithPassword,
  tokenIn,
} from '../_fixtures/account-links'
import { startClubDomainApp } from '../_fixtures/club-domain'

// ISSUE-1210 (phone-first review of E36–E39): every member, organiser and public screen those epics added, at 375 px
// in Polish, light and dark — and its open dialogs, sheets and popovers, which the per-story tests scan closed: no
// sideways scroll, no target under 44 px (R05.1), no blocking axe finding (contrast included) and no raw i18n key on the
// page. The review found the platform dialog (16 px) and sheet (32 px) close buttons, the public language select and
// "Klub" link, the "Mapa" link, the back link of "Wszystkie kluby" under 44 px, and the club switcher's light-on-light
// hover in dark mode (lesson `club-header-button-uses-link-variant`). With `REVIEW_OUT=<dir>` each
// screen is also saved as `<dir>/shots/<name>-<scheme>.png` for the next review.
test.describe.configure({ mode: 'serial', timeout: 1_200_000 })
test.use({ timezoneId: 'Europe/Warsaw', viewport: { width: 375, height: 812 } })

const OUT = process.env.REVIEW_OUT ? path.join(process.env.REVIEW_OUT, 'shots') : null
if (OUT) fs.mkdirSync(OUT, { recursive: true })

let problems: Record<string, unknown> = {}
test.beforeEach(() => {
  problems = {}
})

async function setPolish(page: Page, request: APIRequestContext, adminToken: string) {
  const settings = await updateClubSettings(request, adminToken, { defaultLocale: 'pl' })
  expect(settings.status, JSON.stringify(settings.body)).toBe(200)
  await page
    .context()
    .addCookies([{ name: 'locale', value: 'pl', url: process.env.BASE_URL ?? 'http://localhost:3000' }])
}

/** Targets under 44 px and raw catalog keys (`module.part.key`) shown as text, recorded under `name`. */
async function checkContent(page: Page, name: string) {
  const small = await undersizedTargets(page)
  if (small.length > 0) problems[`${name}: targets under 44 px`] = small
  const rawKeys = await page.evaluate(() =>
    [...new Set(document.body.innerText.match(/\b[a-z][a-z_]+\.[a-z][a-zA-Z_]+\.[a-zA-Z_.]+\b/g) ?? [])].filter(
      (match) => !/\.(pl|com|test|org|localhost)$/.test(match),
    ),
  )
  if (rawKeys.length > 0) problems[`${name}: raw i18n keys`] = rawKeys
}

/** A whole screen: reloaded in light and dark, each scanned (and saved with `REVIEW_OUT`); overflow and targets once. */
async function review(page: Page, testInfo: TestInfo, name: string, ready: () => Promise<void>) {
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    await page.reload()
    await ready()
    // The scheme is on the page and no colour transition is running: a button fading back in after the reload measured
    // half-faded in dark (`open-entries-add`, 1.94:1, CI on #1393).
    await switchColorScheme(page, scheme)
    const blocking = await scanBlockingViolations(page, testInfo, { platformBaseline: true })
    if (blocking.length > 0) problems[`${name} (${scheme})`] = blocking
    if (OUT) await page.screenshot({ path: path.join(OUT, `${name}-${scheme}.png`), fullPage: true })
  }
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await checkContent(page, name)
  await expectNoPageOverflow(page, 375)
  await page.setViewportSize({ width: 375, height: 812 })
}

/** An open dialog, sheet or popover: scanned in both schemes without a reload (which would close it). */
async function reviewOpen(page: Page, testInfo: TestInfo, name: string) {
  for (const scheme of ['light', 'dark'] as const) {
    await switchColorScheme(page, scheme)
    const blocking = await scanBlockingViolations(page, testInfo, { platformBaseline: true })
    if (blocking.length > 0) problems[`${name} (${scheme})`] = blocking
    if (OUT) await page.screenshot({ path: path.join(OUT, `${name}-${scheme}.png`) })
  }
  await switchColorScheme(page, 'light')
  await checkContent(page, name)
}

test('ISSUE-1210 E36 duties at 375 px in Polish', async ({ page, request }, testInfo) => {
  const club = await createClub(request, 'issue-1210-duties')
  try {
    const duties = await dutiesClubFor(request, club)
    const { occurrence, coach, g1 } = duties
    const kiosk = await slotOn(request, coach.token, { occurrenceId: occurrence, name: 'Bufet', capacity: 2 })
    const end = new Date(duties.occurrenceStartAt).getTime() + 90 * 60_000
    await slotOn(request, coach.token, {
      occurrenceId: occurrence,
      name: 'Stolik sędziowski',
      capacity: 1,
      startsAt: new Date(end).toISOString(),
      endsAt: new Date(end + 60 * 60_000).toISOString(),
    })
    await slotOn(request, coach.token, {
      occurrenceId: occurrence,
      name: 'Rozstawienie bramek i pachołków',
      capacity: 3,
      audience: 'section',
    })
    expect((await signUp(request, g1.token, kiosk.id)).status).toBe(201)
    await prepareForAccessibilityScan(page)
    await setPolish(page, request, club.adminToken)

    await signInBrowser(page, request, club, g1.userId, g1.email)
    await page.goto('/club')
    await review(page, testInfo, 'e36-today-guardian', async () => {
      await expect(page.getByTestId('club-today-duties-tile')).toBeVisible()
    })
    await page.goto('/club/duties')
    await review(page, testInfo, 'e36-my-duties', async () => {
      await expect(page.getByTestId('duties-open')).toBeVisible()
    })
    await page.getByTestId('duties-open-slot').first().getByTestId('duties-my-sign-up').click()
    await expect(page.getByTestId('duties-sign-up-confirm')).toBeVisible()
    await reviewOpen(page, testInfo, 'e36-my-duties-confirm-dialog')
    await page.keyboard.press('Escape')
    await page.goto(`/club/occurrences/${occurrence}`)
    await review(page, testInfo, 'e36-session-guardian', async () => {
      await expect(page.getByTestId('duties-session')).toBeVisible()
    })

    await switchBrowserUser(page, request, club, coach.userId, coach.email)
    await page.goto(`/club/occurrences/${occurrence}`)
    await review(page, testInfo, 'e36-session-coach', async () => {
      await expect(page.getByTestId('duties-staff')).toBeVisible()
    })
    await page.getByTestId('duties-add-slot').click()
    await expect(page.getByTestId('duties-slot-name')).toBeVisible()
    await reviewOpen(page, testInfo, 'e36-add-slot-dialog')
    await page.keyboard.press('Escape')

    await switchBrowserUser(page, request, club, duties.coordinator.userId, duties.coordinator.email)
    for (const [route, name] of [
      ['/club/duties', 'e36-duties-coordinator'],
      ['/club/duties/open', 'e36-duties-open'],
      ['/club/duties/templates', 'e36-duties-templates'],
      ['/club/duties/fairness', 'e36-duties-fairness'],
    ] as const) {
      await page.goto(route)
      await review(page, testInfo, name, async () => {
        await expect(page.locator('main')).toBeVisible()
        await page.waitForLoadState('networkidle')
      })
    }
    expect(problems).toEqual({})
  } finally {
    await club.cleanup()
  }
})

test('ISSUE-1210 E37 open events at 375 px in Polish', async ({ page, request }, testInfo) => {
  const club = await createClub(request, 'issue-1210-open-events')
  try {
    const tag = uniqueSuffix()
    const section = await createStructure(request, club.adminToken, 'sections', { name: `Piłka ${tag}` })
    const rafal = await signedInStaff(request, club, {
      firstName: 'Rafał',
      lastName: 'Koordynator',
      role: 'coordinator',
      sectionId: section,
    })
    const event = await openEventWithSignup(request, club, {
      slugPrefix: 'r1210',
      sectionId: section,
      token: rafal.token,
      categories: [
        { name: 'Rocznik 2016', kind: 'team', birthYearFrom: 2016, birthYearTo: 2016, places: 2, feeStandard: 15000 },
        {
          name: 'Trening otwarty 2014–2016',
          kind: 'individual',
          birthYearFrom: 2014,
          birthYearTo: 2016,
          feeStandard: 3000,
          feeMember: 0,
        },
      ],
    })
    const teams = event.categories[0].id
    const entries = []
    for (const name of ['Orlik Wola', 'Sokół Ursus', 'Grom Bemowo']) {
      entries.push(
        await confirmedEntry(
          event.clubSlug,
          event.eventSlug,
          teamEntry(teams, `coach${String(entries.length)}-${tag}@example.test`, { teamName: name }),
        ),
      )
    }
    await prepareForAccessibilityScan(page)
    await setPolish(page, request, club.adminToken)

    await page.goto(`/p/${event.clubSlug}/events/${event.eventSlug}`)
    await review(page, testInfo, 'e37-public-event', async () => {
      await expect(page.getByTestId('open-event-board')).toBeVisible()
    })
    await page.goto(`/p/${event.clubSlug}/events/${event.eventSlug}/signup`)
    await review(page, testInfo, 'e37-signup-form', async () => {
      await expect(page.locator('form').first()).toBeVisible()
      await page.waitForLoadState('networkidle')
    })
    await page.locator('form button[type="submit"]').first().click()
    await expect(page.locator('[aria-invalid="true"]').first()).toBeVisible()
    await reviewOpen(page, testInfo, 'e37-signup-form-errors')
    await page.goto(`/p/${event.clubSlug}/entries/status/${entries[0].statusToken}`)
    await review(page, testInfo, 'e37-entry-status', async () => {
      await page.waitForLoadState('networkidle')
      await expect(page.locator('main, body').first()).toBeVisible()
    })

    await signInBrowser(page, request, club, rafal.userId, rafal.email)
    await page.goto('/club')
    await review(page, testInfo, 'e37-today-organiser', async () => {
      await expect(page.getByTestId('club-today-tiles')).toBeVisible()
    })
    await page.goto('/club/open-events')
    await review(page, testInfo, 'e37-open-events-list', async () => {
      await expect(page.getByTestId('open-event-item').first()).toBeVisible()
    })
    await page.goto(`/club/open-events/${event.clubEventId}/setup`)
    await review(page, testInfo, 'e37-setup', async () => {
      await page.waitForLoadState('networkidle')
      await expect(page.locator('main')).toBeVisible()
    })
    await page.goto(`/club/open-events/${event.clubEventId}/entries`)
    await review(page, testInfo, 'e37-entries-inbox', async () => {
      await expect(page.getByTestId('open-entries-list')).toBeVisible()
    })
    await page.getByTestId('open-entries-row').first().click()
    await expect(page.getByTestId('open-entry-detail')).toBeVisible()
    await review(page, testInfo, 'e37-entry-detail', async () => {
      await expect(page.getByTestId('open-entry-detail')).toBeVisible()
    })
    for (const [suffix, name] of [
      ['check-in', 'e37-check-in'],
      ['standings', 'e37-standings'],
    ] as const) {
      await page.goto(`/club/open-events/${event.clubEventId}/${suffix}`)
      await review(page, testInfo, name, async () => {
        await page.waitForLoadState('networkidle')
        await expect(page.locator('main')).toBeVisible()
      })
    }
    expect(problems).toEqual({})
  } finally {
    await club.cleanup()
  }
})

function installedApp() {
  const native = window.matchMedia.bind(window)
  window.matchMedia = (query: string) => {
    const result = native(query)
    if (!query.includes('display-mode: standalone')) return result
    Object.defineProperty(result, 'matches', { get: () => true, configurable: true })
    return result
  }
}

test('ISSUE-1210 E38 push at 375 px in Polish', async ({ browser, request }, testInfo) => {
  const club = await createClub(request, 'issue-1210-push')
  const stub = await startPushStub()
  try {
    const push = await pushClubFor(request, club)
    const device = newDevice(stub, 'phone')
    const context = await browser.newContext({ viewport: { width: 375, height: 812 }, timezoneId: 'Europe/Warsaw' })
    await context.addInitScript(installedApp)
    await context.addInitScript(mockPush(), {
      endpoint: device.endpoint,
      p256dh: device.p256dh,
      auth: device.auth.toString('base64url'),
    })
    const page = await context.newPage()
    await prepareForAccessibilityScan(page)
    await setPolish(page, request, club.adminToken)
    await signInBrowser(page, page.request, club, push.guardian.userId, push.guardian.email)
    await page.goto('/club')
    await review(page, testInfo, 'e38-today-push-prompt', async () => {
      await expect(page.getByTestId('club-today-push-offer')).toBeVisible({ timeout: 30_000 })
    })
    await page.goto('/club/profile')
    await review(page, testInfo, 'e38-profile-push-off', async () => {
      await expect(page.getByTestId('club-profile-push')).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 })
    })
    const section = page.getByTestId('club-profile-push')
    await section.getByRole('switch').first().click()
    await expect(section.getByTestId('club-profile-push-devices').getByRole('listitem')).toHaveCount(1, {
      timeout: 30_000,
    })
    await review(page, testInfo, 'e38-profile-push-on', async () => {
      await expect(page.getByTestId('club-profile-push-devices')).toBeVisible({ timeout: 30_000 })
    })
    await context.close()
    expect(problems).toEqual({})
  } finally {
    await stub.close()
    await club.cleanup()
  }
})

test('ISSUE-1210 E39 club switcher and Wszystkie kluby at 375 px in Polish', async ({ page, request }, testInfo) => {
  const app = await startClubDomainApp({ VEREINO_ACCOUNT_LINKS: '1' })
  const clubA = await clubAtAddress(request, app, 'r1210a')
  const clubB = await clubAtAddress(request, app, 'r1210b')
  try {
    const email = testEmailFor('Anna')
    const guardian = await memberWithPassword(request, clubA, email, 'Anna')
    const invitation = await invitationFor(request, clubB, email, 'Anna')
    const gToken = (await tokenIn(request, email, guardian.password, clubA.tenantId)).token
    expect((await linkThroughApi(request, clubA, clubB, invitation, gToken)).status).toBe(200)
    await clubFamily(request, clubA, guardian.personId, {
      wardFirstName: 'Ola',
      groupName: 'Orliki',
      regulations: true,
    })
    await clubFamily(request, clubB, invitation.personId, {
      wardFirstName: 'Kuba',
      groupName: 'Balet klasyczny dla początkujących',
      regulations: true,
    })
    await prepareForAccessibilityScan(page)
    for (const club of [clubA, clubB]) {
      expect((await updateClubSettings(request, club.club.adminToken, { defaultLocale: 'pl' })).status).toBe(200)
      await page.context().addCookies([{ name: 'locale', value: 'pl', url: club.origin }])
    }
    await page.goto(`${clubA.origin}/login`)
    const form = page.locator('form[data-auth-ready="1"]')
    await expect(form).toBeVisible()
    await form.locator('input[name="email"]').fill(email)
    await form.locator('input[name="password"]').fill(guardian.password)
    await form.locator('input[name="password"]').press('Enter')
    await page.waitForURL((url) => !url.pathname.startsWith('/login'))

    await page.goto(`${clubA.origin}/club`)
    await review(page, testInfo, 'e39-today-other-clubs', async () => {
      await expect(page.getByTestId('club-today-other-clubs')).toBeVisible()
    })
    await page.getByTestId('club-switcher').click()
    await expect(page.getByTestId('club-switcher-all')).toBeVisible()
    await reviewOpen(page, testInfo, 'e39-switcher-open')
    await page.keyboard.press('Escape')
    await page.goto(`${clubA.origin}/club/all`)
    await review(page, testInfo, 'e39-all-clubs', async () => {
      await expect(page.getByTestId('all-clubs-todo-item').first()).toBeVisible()
    })
    await page.goto(`${clubA.origin}/club/profile`)
    await review(page, testInfo, 'e39-profile-accounts', async () => {
      await page.waitForLoadState('networkidle')
      await expect(page.locator('main')).toBeVisible()
    })
    expect(problems).toEqual({})
  } finally {
    await clubB.club.cleanup()
    await clubA.club.cleanup()
    await app.stop()
  }
})
