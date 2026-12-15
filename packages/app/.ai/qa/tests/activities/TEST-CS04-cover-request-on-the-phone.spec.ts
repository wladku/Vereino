import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { getOccurrence } from '../_fixtures/activities'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { createClub, type Club } from '../_fixtures/club'
import { signInBrowser, switchBrowserUser } from '../_fixtures/club-structure'
import { coverClub, oneOffTraining, type Staff } from '../_fixtures/cover-requests'
import { getMe, putMe } from '../_fixtures/members'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// Coach substitutions spec TEST-CS04 (phase 1, J-CS01 in the browser; UI rows `/club/occurrences/[id]` (coach),
// `/club/cover-requests/[id]` (candidate, coordinator), the Today tile; #1581): on phones (375 px), in English and
// Polish. Marek (en) taps "Ask for cover", writes a note and sends; his session shows "Cover requested · waiting for a
// colleague". Piotr (pl) opens the offer; Bartek (pl) opens it too and taps "Przejmę"; Piotr, a moment later, taps it
// and reads "already taken". Krystyna, the coordinator (en), finds the request on Today under "Waiting for your
// confirmation" and confirms; Bartek now coaches the session. Every screen passes axe in light and dark and does not
// overflow.
test.describe.configure({ timeout: 420_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

const PHONE = { width: 375, height: 812 }

/** Signs `staff` in on `page` (a fresh password), sets their language and returns a fresh API token. */
async function onPhone(
  page: Page,
  request: APIRequestContext,
  club: Club,
  staff: Staff,
  locale: 'en' | 'pl',
  switchUser: boolean,
): Promise<string> {
  const password = switchUser
    ? await switchBrowserUser(page, request, club, staff.userId, staff.email)
    : await signInBrowser(page, request, club, staff.userId, staff.email)
  const token = await getAuthToken(request, staff.email, password)
  const me = await getMe(request, token)
  const set = await putMe(request, token, { preferredLocale: locale }, me.body?.person.updatedAt)
  expect(set.status, JSON.stringify(set.body)).toBe(200)
  await page.setViewportSize(PHONE)
  return token
}

test('TEST-CS04 a coach asks for cover, a colleague takes it and the coordinator confirms on the phone (en, pl)', async ({
  page,
  browser,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-cs04')
  const piotrContext = await browser.newContext({ viewport: PHONE, timezoneId: 'Europe/Warsaw' })
  try {
    const c = await coverClub(request, club)
    const session = await oneOffTraining(request, club, {
      groupId: c.zaki,
      placeId: c.pitch,
      name: 'Trening Żaków',
      date: c.tomorrow,
      coachPersonId: c.coach.personId,
    })
    page.setDefaultTimeout(30_000)
    await prepareForAccessibilityScan(page)

    // --- Marek (en): Ask for cover ---
    await onPhone(page, request, club, c.coach, 'en', false)
    await page.goto(`/club/occurrences/${session.id}?as=coach`)
    await expect(page.getByTestId('club-session-title')).toHaveText('Trening Żaków')
    await expect(page.getByTestId('club-cover-ask')).toHaveText(uiTextIn('en', 'activities.cover.ask.action'))
    await expect(page.getByTestId('club-session-report-absence')).toBeVisible()
    const dialogViolations = await scanInColorSchemes(
      page,
      testInfo,
      '/club/occurrences/[id] ask for cover dialog',
      async () => {
        await page.getByTestId('club-cover-ask').click()
        await expect(page.getByTestId('club-cover-dialog')).toBeVisible()
      },
      { platformBaseline: true },
    )
    expect(dialogViolations).toEqual({})
    await page.setViewportSize(PHONE)
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await page.reload()
    await page.getByTestId('club-cover-ask').click()
    await page.getByTestId('club-cover-note').fill('Wesele kuzyna')
    const asked = page.waitForResponse(
      (response) => response.url().includes('/cover-requests') && response.request().method() === 'POST',
    )
    await page.getByTestId('club-cover-submit').click()
    const askedBody = (await (await asked).json()) as { id?: string }
    const id = String(askedBody.id)
    await expect(page.getByText(uiText('activities.cover.ask.done')).first()).toBeVisible()
    const state = page.getByTestId('club-cover-state')
    await expect(state).toHaveAttribute('data-status', 'open')
    await expect(state).toContainText(uiTextIn('en', 'activities.cover.state.open'))
    await expect(page.getByTestId('club-cover-withdraw')).toBeVisible()
    await expect(page.getByTestId('club-cover-ask')).toHaveCount(0)
    await expectNoPageOverflow(page)
    expect(
      await scanInColorSchemes(page, testInfo, '/club/occurrences/[id] cover requested', async () => {
        await expect(page.getByTestId('club-cover-state')).toBeVisible()
      }),
    ).toEqual({})

    // --- Piotr (pl) opens the offer first, in his own browser ---
    const piotrPage = await piotrContext.newPage()
    piotrPage.setDefaultTimeout(30_000)
    await onPhone(piotrPage, request, club, c.piotr, 'pl', false)
    await piotrPage.goto(`/club/cover-requests/${id}`)
    await expect(piotrPage.getByTestId('club-cover-accept')).toHaveText(
      uiTextIn('pl', 'activities.cover.accept.action'),
    )

    // --- Bartek (pl) takes it ---
    await onPhone(page, request, club, c.bartek, 'pl', true)
    await page.goto('/club')
    const offer = page.locator(`[data-testid="club-today-cover"][data-id="${id}"]`)
    await expect(offer).toHaveAttribute('data-role', 'candidate')
    await offer.getByRole('link').click()
    await expect(page.getByTestId('club-cover-title')).toContainText('Trening Żaków')
    await expect(page.getByText('Wesele kuzyna')).toBeVisible()
    expect(
      await scanInColorSchemes(page, testInfo, '/club/cover-requests/[id] offer', async () => {
        await expect(page.getByTestId('club-cover-accept')).toBeVisible()
      }),
    ).toEqual({})
    await page.setViewportSize(PHONE)
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await page.reload()
    await page.getByTestId('club-cover-accept').click()
    await expect(page.getByTestId('club-cover-state')).toHaveAttribute('data-status', 'accepted')
    await expect(page.getByTestId('club-cover-state')).toContainText(
      uiTextIn('pl', 'activities.cover.state.youAccepted'),
    )
    await expectNoPageOverflow(page)

    // --- Piotr was slower: "already taken" ---
    await piotrPage.getByTestId('club-cover-accept').click()
    await expect(piotrPage.getByTestId('club-cover-taken')).toContainText(uiTextIn('pl', 'activities.cover.page.taken'))
    await expectNoPageOverflow(piotrPage)

    // --- Krystyna (en) confirms from Today ---
    await onPhone(page, request, club, c.academyCoordinator, 'en', true)
    await page.goto('/club')
    const toConfirm = page.getByTestId('club-tile-cover-confirm')
    await expect(toConfirm).toContainText(uiTextIn('en', 'activities.cover.today.confirmTitle'))
    await toConfirm.locator(`[data-id="${id}"]`).getByRole('link').click()
    await expect(page.getByTestId('club-cover-confirm')).toBeVisible()
    expect(
      await scanInColorSchemes(page, testInfo, '/club/cover-requests/[id] confirmation', async () => {
        await expect(page.getByTestId('club-cover-confirm')).toBeVisible()
      }),
    ).toEqual({})
    await page.setViewportSize(PHONE)
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await page.reload()
    await page.getByTestId('club-cover-confirm').click()
    await expect(page.getByTestId('club-cover-state')).toHaveAttribute('data-status', 'confirmed')
    await expect(page.getByTestId('club-cover-announcement')).toHaveText(
      uiTextIn('en', 'activities.cover.confirm.done'),
    )
    await expectNoPageOverflow(page)
    expect((await getOccurrence(request, club.adminToken, session.id)).body?.coachPersonId).toBe(c.bartek.personId)
  } finally {
    await piotrContext.close()
    await club.cleanup()
  }
})
