import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { CLUB_ZONE, addDays, weekdayOf } from '../_fixtures/activities'
import { familyFor, oneOff } from '../_fixtures/attendance'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { calendarDate, createClub, uniqueSuffix } from '../_fixtures/club'
import { signOutBrowser } from '../_fixtures/club-structure'
import { invitedGuardianOf, linkFor, pathOf } from '../_fixtures/invitation-links'
import { capturedEmails, signInThroughForm } from '../_fixtures/members'
import { createGuardianship } from '../_fixtures/people'
import { uiText } from '../_fixtures/ui-text'

// Issue #1901 (E53, synthetic walkthrough finding M1): a guardian who has just set the password sees what comes next.
// The path is walked as the guardian takes it, at 375 px: the coach's invitation link (the QR code opens the same URL)
// or the invitation e-mail's link → the platform's password page → sign-in → Today (`/club`), with no other screen in
// between. Today's calendar tile then says, for each child with nothing today or tomorrow, their next session — date,
// time, the child's name, the activity and the place, linking to the session page — next to "Open the calendar"; with
// nothing planned in the two weeks it reads, one sentence says so. Covered: two children (two next sessions), one child,
// no upcoming session; en and pl, light and dark (axe in both schemes, no horizontal overflow). Screenshots of every
// step are attached to the test's output.
test.describe.configure({ timeout: 480_000 })
test.use({ timezoneId: CLUB_ZONE })

async function setLocale(page: Page, locale: 'en' | 'pl') {
  const response = await page.request.post('/api/auth/locale', { data: { locale } })
  expect(response.status(), await response.text()).toBe(200)
}

async function shot(page: Page, testInfo: TestInfo, name: string) {
  const path = testInfo.outputPath(`${name}.png`)
  await page.screenshot({ path, fullPage: true })
  await testInfo.attach(name, { path, contentType: 'image/png' })
}

/** "Thu, Nov 7" (en) or "czw., 7 lis" (pl) for a club-zone calendar date, as the next-session row shows it. */
function dayPattern(date: string): RegExp {
  const day = (locale: string) =>
    new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
      new Date(`${date}T12:00:00Z`),
    )
  const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`${escape(day('en'))}|${escape(day('pl'))}`)
}

/** The password page in the browser: types the new password twice and waits until it has left `/reset`. */
async function setPasswordOnPage(page: Page, testInfo: TestInfo, label: string): Promise<string> {
  const password = `Vereino-${uniqueSuffix()}-Aa1!`
  const form = page.locator('form[data-auth-ready="1"]')
  await expect(form).toBeVisible()
  await shot(page, testInfo, `${label}-2-set-password`)
  await form.locator('input[name="password"]').fill(password)
  await form.locator('input[name="confirmPassword"]').fill(password)
  await form.locator('button[type="submit"]').click()
  await page.waitForURL((url) => !url.pathname.startsWith('/reset'))
  // The platform asks for the new password once more on the sign-in page; nothing else comes between.
  await expect(page).toHaveURL(/\/login/)
  await shot(page, testInfo, `${label}-3-sign-in`)
  return password
}

test('ISSUE-1901 after setting the password a guardian lands on Today with each child’s next session or a nothing-planned sentence', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(480_000)
  const club = await createClub(request, 'issue-1901')
  try {
    const family = await familyFor(request, club)
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    const today = calendarDate()

    // A guardian of two children (Hania: Żaki and the pool group; Kuba: Żaki), invited, no password yet.
    const two = await invitedGuardianOf(request, club, family.younger.personId, {
      firstName: 'Wanda',
      lastName: 'Wiktoria',
    })
    await createGuardianship(request, club.adminToken, {
      guardianPersonId: two.personId,
      wardPersonId: family.elder.personId,
      isPrimaryPayer: false,
      consents: { regulations: true },
      validFrom: calendarDate(-30),
    })
    // A guardian of one child (Stanislaw: Żaki), invited by e-mail.
    const one = await invitedGuardianOf(request, club, family.other.child.personId, {
      firstName: 'Olga',
      lastName: 'Wiktoria',
    })

    // 1. The coach's link (the QR code opens the same URL) → set the password → sign in → Today, with nothing planned.
    const url = await linkFor(request, club.adminToken, two.personId)
    await page.goto(pathOf(url))
    await expect(page.getByTestId('invitation-page')).toHaveAttribute('data-state', 'valid')
    await shot(page, testInfo, 'link-1-invitation-page')
    await page.getByTestId('invitation-page-start').click()
    await page.waitForURL(/\/reset\//)
    const twoPassword = await setPasswordOnPage(page, testInfo, 'link')
    await signInThroughForm(page, two.email, twoPassword)
    await expect(page).toHaveURL(/\/club$/)
    const calendarTile = page.getByTestId('club-today-calendar-tile')
    await expect(calendarTile.getByTestId('club-today-empty')).toHaveText(
      uiText('activities.club.today.nothingPlanned', { exact: true }),
    )
    await expect(calendarTile.getByTestId('club-today-next')).toHaveCount(0)
    await expect(calendarTile.getByRole('link', { name: uiText('activities.club.today.openCalendar') })).toBeVisible()
    await shot(page, testInfo, 'link-4-today-nothing-planned')

    // 2. Sessions come: the pool class (Hania) in two days, a Żaki training (Hania and Kuba) in four. Each child's next
    // session shows once: Hania's pool class, Kuba's training.
    const poolDay = addDays(today, 2)
    const pitchDay = addDays(today, 4)
    await oneOff(request, club, family.poolCoordinator.token, {
      groupId: family.poolGroup,
      placeId: family.poolPlace,
      name: 'Nauka pływania',
      type: 'training',
      weekday: weekdayOf(poolDay),
      fromDaysAhead: 2,
      start: '18:00',
      end: '19:00',
    })
    await oneOff(request, club, family.academyCoordinator.token, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening Żaków',
      type: 'training',
      weekday: weekdayOf(pitchDay),
      fromDaysAhead: 4,
      start: '17:00',
      end: '18:30',
    })
    await prepareForAccessibilityScan(page)
    for (const locale of ['en', 'pl'] as const) {
      await setLocale(page, locale)
      await page.reload()
      await expect(calendarTile.getByTestId('club-today-empty')).toHaveText(
        uiText('activities.club.today.empty', { exact: true }),
      )
      const next = calendarTile.getByTestId('club-today-next')
      await expect(next.getByRole('heading', { name: uiText('activities.club.today.nextSession') })).toBeVisible()
      const rows = next.getByTestId('club-today-next-session')
      await expect(rows).toHaveCount(2)
      await expect(rows.nth(0)).toContainText(dayPattern(poolDay))
      await expect(rows.nth(0)).toContainText('18:00')
      await expect(rows.nth(0)).toContainText(`${family.younger.firstName} · Nauka pływania`)
      await expect(rows.nth(0)).toContainText('Pływalnia miejska')
      await expect(rows.nth(1)).toContainText(dayPattern(pitchDay))
      await expect(rows.nth(1)).toContainText('17:00')
      // The training concerns both children, so the row names both; the calendar read fixes no order between them.
      await expect(rows.nth(1)).toContainText(family.elder.firstName)
      await expect(rows.nth(1)).toContainText(family.younger.firstName)
      await expect(rows.nth(1)).toContainText(' · Trening Żaków')
      await expect(rows.nth(1)).toContainText('Boisko A')
      await expect(rows.nth(0)).toHaveAttribute('href', /\/club\/occurrences\/[0-9a-f-]+\?as=guardian/)
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
        await shot(page, testInfo, `link-5-today-two-children-${locale}-${colorScheme}`)
      }
    }
    const violations = await scanInColorSchemes(page, testInfo, '/club next sessions', async () => {
      await expect(calendarTile.getByTestId('club-today-next-session')).toHaveCount(2)
    })
    expect(violations).toEqual({})
    await expectNoPageOverflow(page)
    await page.emulateMedia({ colorScheme: 'light' })

    // 3. The invitation e-mail's link → set the password → sign in → Today with the one child's next session.
    await signOutBrowser(page)
    await expect.poll(() => capturedEmails(one.email).length, { timeout: 20_000 }).toBeGreaterThan(0)
    const resetLink = capturedEmails(one.email)
      .at(-1)
      ?.links.find((href) => href.includes('/reset/'))
    expect(resetLink, JSON.stringify(capturedEmails(one.email).at(-1))).toBeTruthy()
    await page.goto(new URL(String(resetLink)).pathname + new URL(String(resetLink)).search)
    const onePassword = await setPasswordOnPage(page, testInfo, 'email')
    await signInThroughForm(page, one.email, onePassword)
    await expect(page).toHaveURL(/\/club$/)
    const oneRows = page.getByTestId('club-today-calendar-tile').getByTestId('club-today-next-session')
    await expect(oneRows).toHaveCount(1)
    await expect(oneRows).toContainText(dayPattern(pitchDay))
    await expect(oneRows).toContainText(`${family.other.child.firstName} · Trening Żaków`)
    await expect(oneRows).toContainText('Boisko A')
    await expectNoPageOverflow(page)
    await shot(page, testInfo, 'email-4-today-one-child')
  } finally {
    await club.cleanup()
  }
})
