import { expect, test, type Page } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { memberAccount } from '../_fixtures/attendance'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { feedTokenOf } from '../_fixtures/calendar-feeds'
import {
  OPTIMISTIC_LOCK_HEADER,
  birthDateTurning,
  calendarDate,
  call,
  createClub,
  createPerson,
  uniqueSuffix,
} from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { addMembership, createGroup, signedInStaff } from '../_fixtures/groups'
import { getMe, putMe } from '../_fixtures/members'
import { createGuardianship } from '../_fixtures/people'
import { publish } from '../_fixtures/publication'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// Calendar subscription feed spec TEST-CF09, the guardian part (REQ-CF01, REQ-CF06; phase 1, #1827): "Calendar on your
// phone" on `/club/profile` at 375 px, in Polish and English, light and dark, without blocking axe violations or page
// overflow. With the keyboard only the guardian turns the feed on — the address appears once, with the focus on its
// heading, the "Add to Apple Calendar / Outlook" (`webcal:`) and Google links — copies it (the clipboard holds it and a
// live region says so), reissues it (a new address after a confirmation) and turns it off (after a confirmation).
// `/club/calendar` links to the section. No member read of the page answers 403 or 404. With the switch off (a club
// address of an app started with `VEREINO_CALENDAR_FEEDS=off`) neither the section nor the calendar link shows.
// The coach part (REQ-CF03, J-CF03; phase 2, #1852): the guardian, who does not coach, is not offered "Sessions of the
// groups I coach"; a coach is, unticked by default, in both languages; with the keyboard the coach ticks it and turns
// the feed on, and after a reload the option stays ticked — at 375 px, light and dark, axe clean, no 403 or 404. When
// the coach role ends while the page is open, a save is refused by design (403); the section reloads without the
// option and says so, instead of failing silently.
test.describe.configure({ timeout: 600_000 })

async function setProfileLocale(request: Parameters<typeof getMe>[0], token: string, locale: 'pl' | 'en') {
  const me = await getMe(request, token)
  const saved = await putMe(
    request,
    token,
    { preferredLocale: locale },
    (me.body as { person?: { updatedAt?: string | null } } | null)?.person?.updatedAt,
  )
  expect(saved.status, JSON.stringify(saved.body)).toBe(200)
}

async function confirmDialog(page: Page, key: string): Promise<void> {
  const dialog = page.getByRole('alertdialog').or(page.getByRole('dialog'))
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: uiText(key, { exact: true }) }).click()
  await expect(dialog).toBeHidden()
}

async function signInAtClub(page: Page, origin: string, email: string, password: string): Promise<void> {
  await page.goto(`${origin}/login`)
  const form = page.locator('form[data-auth-ready="1"]')
  await expect(form).toBeVisible()
  await form.locator('input[name="email"]').fill(email)
  await form.locator('input[name="password"]').fill(password)
  const answer = page.waitForResponse((response) => response.url().endsWith('/api/auth/login'))
  await form.locator('input[name="password"]').press('Enter')
  expect((await answer).ok()).toBe(true)
}

test('TEST-CF09 a guardian turns the calendar feed on, copies, reissues and turns it off on the phone; hidden while the switch is off', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-cf09')
  let app: ClubDomainApp | null = null
  try {
    const admin = club.adminToken
    const today = calendarDate()
    const section = await createStructure(request, admin, 'sections', { name: 'Akademia' })
    const group = await createGroup(request, admin, { sectionId: section, name: 'Orliki CF09', kind: 'team' })
    const guardianId = await createPerson(request, admin, {
      firstName: 'Agata',
      lastName: 'Kalendarzowa',
      birthDate: birthDateTurning(38),
    })
    const wardId = await createPerson(request, admin, {
      firstName: 'Tymek',
      lastName: 'Kalendarzowy',
      birthDate: birthDateTurning(9),
    })
    await createGuardianship(request, admin, {
      guardianPersonId: guardianId,
      wardPersonId: wardId,
      isPrimaryPayer: true,
      validFrom: today,
    })
    await addMembership(request, admin, { groupId: group, personId: wardId, role: 'participant', validFrom: today })
    const guardian = await memberAccount(request, club, guardianId, 'cf09')
    const slug = `cf09-${uniqueSuffix()}`
    await publish(request, admin, slug, [])

    const refused: string[] = []
    page.on('response', (response) => {
      if (response.url().includes('/api/') && [403, 404].includes(response.status())) {
        refused.push(`${String(response.status())} ${response.url()}`)
      }
    })
    const password = await signInBrowser(page, request, club, guardian.userId, guardian.email)
    const token = await getAuthToken(request, guardian.email, password)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])

    const sectionBox = page.getByTestId('club-profile-calendar-feed')
    const violations: Record<string, unknown> = {}
    for (const locale of ['pl', 'en'] as const) {
      await setProfileLocale(request, token, locale)
      await page.goto('/club/profile')
      await expect(sectionBox.getByTestId('club-profile-calendar-feed-off')).toBeVisible()
      await expect(sectionBox.getByRole('heading', { level: 2 })).toHaveText(
        uiTextIn(locale, 'activities.calendarFeed.title'),
      )
      await expect(page.locator('#club-profile-calendar-feed-wards')).toBeChecked()
      // The section says beforehand that a password change or reset turns the link off (REQ-CF09, #1954).
      await expect(sectionBox.getByTestId('club-profile-calendar-feed-password-note')).toHaveText(
        uiTextIn(locale, 'activities.calendarFeed.passwordNote'),
      )
      // Not a coach: the coach option is not offered (phase 2, #1852).
      await expect(page.locator('#club-profile-calendar-feed-coach')).toHaveCount(0)
      await expectNoPageOverflow(page, 375)
      Object.assign(
        violations,
        await scanInColorSchemes(
          page,
          testInfo,
          `/club/profile calendar feed off (${locale})`,
          async () => {
            await expect(sectionBox.getByTestId('club-profile-calendar-feed-off')).toBeVisible()
          },
          { platformBaseline: true },
        ),
      )
    }
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })

    // Turn on with the keyboard: the address shows once, the focus moves to its heading.
    const turnOn = sectionBox.getByTestId('club-profile-calendar-feed-turn-on')
    await turnOn.focus()
    await page.keyboard.press('Enter')
    await expect(sectionBox.getByTestId('club-profile-calendar-feed-issued')).toBeVisible()
    await expect(page.locator('#club-profile-calendar-feed-address-title')).toBeFocused()
    const address = await sectionBox.getByTestId('club-profile-calendar-feed-address').inputValue()
    const firstToken = feedTokenOf(address)
    await expect(sectionBox.getByTestId('club-profile-calendar-feed-webcal')).toHaveAttribute(
      'href',
      address.replace(/^https?:\/\//, 'webcal://'),
    )
    await expect(sectionBox.getByTestId('club-profile-calendar-feed-google')).toHaveAttribute(
      'href',
      /^https:\/\/calendar\.google\.com\//,
    )
    await expectNoPageOverflow(page, 375)

    // Copy: the clipboard holds the address and the live region says so.
    const copy = sectionBox.getByTestId('club-profile-calendar-feed-copy')
    await copy.focus()
    await page.keyboard.press('Enter')
    await expect(sectionBox.getByTestId('club-profile-calendar-feed-copied')).toHaveText(
      uiTextIn('en', 'activities.calendarFeed.copied'),
    )
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(address)
    Object.assign(
      violations,
      await scanInColorSchemes(
        page,
        testInfo,
        '/club/profile calendar feed on (en)',
        async () => {
          await expect(sectionBox.getByTestId('club-profile-calendar-feed-on')).toBeVisible()
        },
        { platformBaseline: true },
      ),
    )
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    // After a reload the address is gone for good: only the state shows.
    await expect(sectionBox.getByTestId('club-profile-calendar-feed-issued')).toHaveCount(0)
    await expect(sectionBox.getByTestId('club-profile-calendar-feed-last-read')).toHaveText(
      uiTextIn('en', 'activities.calendarFeed.lastReadNever'),
    )
    await expect(sectionBox.getByTestId('club-profile-calendar-feed-password-note')).toHaveText(
      uiTextIn('en', 'activities.calendarFeed.passwordNote'),
    )

    // Reissue after a confirmation: a new address.
    await sectionBox.getByTestId('club-profile-calendar-feed-reissue').click()
    await confirmDialog(page, 'activities.calendarFeed.actions.reissue')
    await expect(sectionBox.getByTestId('club-profile-calendar-feed-issued')).toBeVisible()
    const reissued = await sectionBox.getByTestId('club-profile-calendar-feed-address').inputValue()
    expect(feedTokenOf(reissued)).not.toBe(firstToken)

    // `/club/calendar` links to the section.
    await page.goto('/club/calendar')
    const link = page.getByTestId('club-calendar-feed-link')
    await expect(link).toBeVisible()
    await expect(link).toHaveAttribute('href', '/club/profile#club-profile-section-calendar-feed')
    await link.click()
    await expect(page).toHaveURL(/\/club\/profile#club-profile-section-calendar-feed$/)
    await expect(sectionBox.getByTestId('club-profile-calendar-feed-on')).toBeVisible()

    // Turn off after a confirmation.
    await sectionBox.getByTestId('club-profile-calendar-feed-turn-off').click()
    await confirmDialog(page, 'activities.calendarFeed.actions.turnOff')
    await expect(sectionBox.getByTestId('club-profile-calendar-feed-off')).toBeVisible()
    await expect(sectionBox.getByTestId('club-profile-calendar-feed-message')).toHaveText(
      uiTextIn('en', 'activities.calendarFeed.turnedOff'),
    )
    expect(refused, 'no member read answers 403 or 404').toEqual([])

    // The switch off: on a club address of an app with `VEREINO_CALENDAR_FEEDS=off`, no section and no link.
    app = await startClubDomainApp({ VEREINO_CALENDAR_FEEDS: 'off' })
    const origin = app.clubUrl(slug)
    await signInAtClub(page, origin, guardian.email, password)
    const state = page.waitForResponse((response) => response.url().endsWith('/api/activities/calendar-feed'))
    await page.goto(`${origin}/club/profile`)
    expect((await state).status()).toBe(200)
    await expect(page.getByTestId('club-profile-jump')).toBeVisible()
    await expect(page.getByTestId('club-profile-calendar-feed')).toHaveCount(0)
    await expect(page.getByTestId('club-profile-jump-calendar')).toHaveCount(0)
    const calendarState = page.waitForResponse((response) => response.url().endsWith('/api/activities/calendar-feed'))
    await page.goto(`${origin}/club/calendar`)
    await calendarState
    await expect(page.getByTestId('club-calendar-feed-link')).toHaveCount(0)
    expect(violations).toEqual({})
  } finally {
    await app?.stop()
    await club.cleanup()
  }
})

test('TEST-CF09 a coach is offered the groups they coach, unticked, and turns the feed on with them', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-cf09-coach')
  try {
    const admin = club.adminToken
    const today = calendarDate()
    const section = await createStructure(request, admin, 'sections', { name: 'Akademia' })
    const group = await createGroup(request, admin, { sectionId: section, name: 'Orliki CF09 trener', kind: 'team' })
    const coach = await signedInStaff(request, club, { firstName: 'Tomasz', lastName: 'Prowadzący', role: 'coach' })
    await addMembership(request, admin, { groupId: group, personId: coach.personId, role: 'coach', validFrom: today })

    const refused: string[] = []
    page.on('response', (response) => {
      if (response.url().includes('/api/') && [403, 404].includes(response.status())) {
        refused.push(`${String(response.status())} ${response.url()}`)
      }
    })
    const password = await signInBrowser(page, request, club, coach.userId, coach.email)
    const token = await getAuthToken(request, coach.email, password)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })

    const sectionBox = page.getByTestId('club-profile-calendar-feed')
    const coachSwitch = page.locator('#club-profile-calendar-feed-coach')
    const violations: Record<string, unknown> = {}
    for (const locale of ['pl', 'en'] as const) {
      await setProfileLocale(request, token, locale)
      await page.goto('/club/profile')
      await expect(sectionBox.getByTestId('club-profile-calendar-feed-off')).toBeVisible()
      await expect(sectionBox.getByTestId('club-profile-calendar-feed-perspectives')).toContainText(
        uiTextIn(locale, 'activities.calendarFeed.perspectives.coach'),
      )
      // Never ticked by default, even for a coach.
      await expect(coachSwitch).not.toBeChecked()
      await expectNoPageOverflow(page, 375)
      Object.assign(
        violations,
        await scanInColorSchemes(
          page,
          testInfo,
          `/club/profile calendar feed coach option (${locale})`,
          async () => {
            await expect(coachSwitch).toBeVisible()
          },
          { platformBaseline: true },
        ),
      )
    }
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })

    // With the keyboard: tick the coached groups and turn the feed on.
    await coachSwitch.focus()
    await page.keyboard.press('Space')
    await expect(coachSwitch).toBeChecked()
    const turnOn = sectionBox.getByTestId('club-profile-calendar-feed-turn-on')
    await turnOn.focus()
    await page.keyboard.press('Enter')
    await expect(sectionBox.getByTestId('club-profile-calendar-feed-issued')).toBeVisible()
    await expect(page.locator('#club-profile-calendar-feed-address-title')).toBeFocused()

    // After a reload the feed keeps the option.
    await page.reload()
    await expect(sectionBox.getByTestId('club-profile-calendar-feed-on')).toBeVisible()
    await expect(coachSwitch).toBeChecked()
    await expectNoPageOverflow(page, 375)
    expect(refused, 'no member read answers 403 or 404').toEqual([])
    expect(violations).toEqual({})

    // The coach role ends (as of yesterday) while the page is open: Save is refused (403 by design), the section
    // reloads without the coach option and says that the access changed.
    const assignments = await call<{
      items?: { id: string; role: string; updatedAt: string; validTo: string | null }[]
    }>(request, 'GET', `/api/people/role-assignments?personId=${coach.personId}&pageSize=100`, admin)
    const coachRole = assignments.body?.items?.find((item) => item.role === 'coach' && item.validTo === null)
    if (!coachRole) throw new Error(`[test] the coach role: ${JSON.stringify(assignments.body)}`)
    const ended = await call(request, 'POST', `/api/people/role-assignments/${coachRole.id}/end`, admin, {
      data: { validTo: calendarDate(-1) },
      headers: { [OPTIMISTIC_LOCK_HEADER]: coachRole.updatedAt },
    })
    expect(ended.status, JSON.stringify(ended.body)).toBe(200)
    const save = sectionBox.getByTestId('club-profile-calendar-feed-save')
    // Each attempt waits for its own `PUT`; the post-commit role sync usually lands before the first one.
    await expect
      .poll(
        async () => {
          await expect(save).toBeEnabled()
          const answer = page.waitForResponse(
            (response) =>
              response.url().endsWith('/api/activities/calendar-feed') && response.request().method() === 'PUT',
          )
          await save.click()
          return (await answer).status()
        },
        { timeout: 60_000 },
      )
      .toBe(403)
    await expect(sectionBox.getByTestId('club-profile-calendar-feed-message')).toHaveText(
      uiTextIn('en', 'activities.calendarFeed.errors.accessChanged'),
    )
    await expect(coachSwitch).toHaveCount(0)
    await expect(sectionBox.getByTestId('club-profile-calendar-feed-on')).toBeVisible()
  } finally {
    await club.cleanup()
  }
})
