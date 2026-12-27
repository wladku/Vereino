import { expect, test } from '@playwright/test'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { dutiesClubFor, myDuties, myDutiesSummary, signUp, slotOn } from '../_fixtures/duties'
import { uiText } from '../_fixtures/ui-text'

// TEST-VD10 (volunteer duty spec REQ-VD10, M-D2, M-D3, VD-AC-10; #1127): a guardian of two Żaki children with a duty
// ahead and open slots: `GET /api/duties/my` lists their duty and the open slots they may take (each once, though both
// children make them eligible; a whole-section slot included, a slot of another group not); the Today tile counts the
// open slots and names the next duty; from the tile to `/club/duties` and a one-tap sign-up (the who-sees-what text
// first); a guardian of Orliki sees only the section slot. At 375 px in en and pl, light and dark: no overflow, axe-clean,
// and no duties read refused on Today or the page.
test.describe.configure({ timeout: 600_000 })

test('TEST-VD10 the Today tile and /club/duties show the member’s duties and open slots', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-vd10-my-duties')
  try {
    const duties = await dutiesClubFor(request, club)
    const { occurrence, coach, g1, other } = duties
    const kiosk = await slotOn(request, coach.token, { occurrenceId: occurrence, name: 'Bufet', capacity: 2 })
    // The scorer's table right after the match: it must not overlap G1's kiosk duty (409 `duties_overlap`).
    const end = new Date(duties.occurrenceStartAt).getTime() + 90 * 60_000
    const table = await slotOn(request, coach.token, {
      occurrenceId: occurrence,
      name: 'Stolik',
      capacity: 1,
      startsAt: new Date(end).toISOString(),
      endsAt: new Date(end + 60 * 60_000).toISOString(),
    })
    const setup = await slotOn(request, coach.token, {
      occurrenceId: occurrence,
      name: 'Rozstawienie',
      capacity: 2,
      audience: 'section',
    })
    const signed = await signUp(request, g1.token, kiosk.id)
    expect(signed.status, JSON.stringify(signed.body)).toBe(201)

    // The API: G1's duty, and the open slots once each (G1 guards two Żaki children).
    const mine = await myDuties(request, g1.token)
    expect(mine.status, JSON.stringify(mine.body)).toBe(200)
    expect(mine.body?.mine.map((row) => row.slotId)).toEqual([kiosk.id])
    expect(mine.body?.open.items.map((row) => row.slotId).sort()).toEqual([table.id, setup.id].sort())
    expect(mine.body?.open).toMatchObject({ total: 2, page: 1, totalPages: 1 })
    const summary = await myDutiesSummary(request, g1.token)
    expect(summary.body).toMatchObject({ next: { slotId: kiosk.id, name: 'Bufet' }, openCount: 2 })
    // A guardian of Orliki takes only the whole-section slot; a staff member without wards sees nothing to take.
    expect((await myDuties(request, other.token)).body?.open.items.map((row) => row.slotId)).toEqual([setup.id])
    expect((await myDuties(request, coach.token)).body).toMatchObject({ mine: [], open: { total: 0 } })

    const refused: string[] = []
    page.on('response', (response) => {
      if (response.url().includes('/api/duties/') && response.status() >= 400) {
        refused.push(`${String(response.status())} ${response.url()}`)
      }
    })
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, g1.userId, g1.email)

    // M-D3: the Today tile names the next duty and counts the open slots.
    await page.goto('/club')
    const tile = page.getByTestId('club-today-duties-tile')
    await expect(tile).toBeVisible()
    await expect(tile.getByTestId('club-today-duties-next')).toContainText('Bufet')
    await expect(tile.getByTestId('club-today-duties-open')).toHaveAttribute('data-count', '2')

    // #2037: a dropped `duties.use` check is retried, so the tile still appears without a reload.
    let dropped = 0
    await page.route('**/api/auth/feature-check', async (route) => {
      if (dropped === 0 && (route.request().postData() ?? '').includes('duties.use')) {
        dropped += 1
        await route.abort('internetdisconnected')
        return
      }
      await route.fallback()
    })
    await page.goto('/club')
    await expect(page.getByTestId('club-today-duties-tile')).toBeVisible()
    expect(dropped).toBe(1)
    await page.unrouteAll({ behavior: 'wait' })

    // M-D2: from the tile to the page; one tap signs up for the scorer's table.
    await tile.getByTestId('club-today-duties-open').click()
    await expect(page).toHaveURL(/\/club\/duties$/)
    await expect(page.getByTestId('duties-mine-slot')).toHaveCount(1)
    const open = page.getByTestId('duties-open-slot')
    await expect(open).toHaveCount(2)
    await open.filter({ hasText: 'Stolik' }).getByTestId('duties-my-sign-up').click()
    await page.getByTestId('duties-sign-up-confirm').click()
    await expect(page.getByTestId('duties-my-live')).toHaveText(uiText('duties.my.signedUp'))
    await expect(page.getByTestId('duties-mine-slot')).toHaveCount(2)
    await expect(page.getByTestId('duties-open-slot')).toHaveCount(1)

    // en and pl, light and dark, 375 px: Today and /club/duties without overflow, axe-clean.
    for (const locale of ['en', 'pl'] as const) {
      await page
        .context()
        .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL || 'http://localhost:3000' }])
      await page.goto('/club')
      await expect(page.getByTestId('club-today-duties-tile')).toBeVisible()
      await expectNoPageOverflow(page, 375)
      await prepareForAccessibilityScan(page)
      const today = await scanInColorSchemes(page, testInfo, `today duties ${locale}`, async () => {
        await expect(page.getByTestId('club-today-duties-tile')).toBeVisible()
      })
      expect(today).toEqual({})
      await page.goto('/club/duties')
      await expect(page.getByTestId('duties-mine')).toBeVisible()
      await expectNoPageOverflow(page, 375)
      await prepareForAccessibilityScan(page)
      const list = await scanInColorSchemes(page, testInfo, `my duties ${locale}`, async () => {
        await expect(page.getByTestId('duties-open')).toBeVisible()
      })
      expect(list).toEqual({})
    }
    expect(refused).toEqual([])
  } finally {
    await club.cleanup()
  }
})
