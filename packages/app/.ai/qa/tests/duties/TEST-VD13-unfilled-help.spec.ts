import { expect, test } from '@playwright/test'
import { addDays } from '../_fixtures/activities'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { createClub, mercato } from '../_fixtures/club'
import { signInBrowser, switchBrowserUser } from '../_fixtures/club-structure'
import {
  dutiesClubFor,
  dutyNoticeCount,
  dutyNoticeTypes,
  freePlaceCounts,
  openDuties,
  requestHelp,
  runDutiesTick,
  signUp,
  slotOn,
} from '../_fixtures/duties'
import { createMatch } from '../_fixtures/lifts'
import { uiText } from '../_fixtures/ui-text'

// TEST-VD13 (volunteer duty spec REQ-VD13, VD-AC-13, S-D2; #1128): a match with two unfilled slots (Bufet for the team,
// 1 of 2 taken by G1; Stolik for the whole section). The tick 23 h before the start tells the coordinator and the coach
// once per slot that it is still unfilled. The coach asks for help with Bufet: it goes to the eligible people not on the
// slot (G2 and the adult participant), never to G1 or another team's guardian; a second request within 6 h answers 429
// `duties_help_too_soon`; another team's coach gets 404, a guardian 403. The unfilled view and the counts answer the
// coach and the coordinator, not another team's coach. In the browser (375 px) the coordinator sees both slots on
// `/club/duties/open` with Bufet's help request waiting, copies a share text that names no volunteer, and the coach's
// session list shows "Dyżury: 2 wolnych miejsc"; the page is axe-clean in en and pl, light and dark. Another team's
// coach assigned to a second Żaki match (roster staff without a grant, #1174) finds its slot in the view and the badge.
test.describe.configure({ timeout: 600_000 })

const HOUR = 3_600_000

test('TEST-VD13 coach and coordinator see unfilled slots, ask for help every 6 h and copy a text without names', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-vd13-unfilled-help')
  try {
    const duties = await dutiesClubFor(request, club)
    const { occurrence } = duties
    const bufet = await slotOn(request, duties.coach.token, { occurrenceId: occurrence, name: 'Bufet', capacity: 2 })
    const stolik = await slotOn(request, duties.coach.token, {
      occurrenceId: occurrence,
      name: 'Stolik',
      capacity: 1,
      audience: 'section',
    })
    expect((await signUp(request, duties.g1.token, bufet.id)).status).toBe(201)

    // The "still unfilled" notice: once per slot, to the coordinator and the coach.
    const dayAhead = new Date(new Date(duties.occurrenceStartAt).getTime() - 23 * HOUR)
    expect(runDutiesTick(club, mercato, dayAhead).unfilled).toBe(2)
    runDutiesTick(club, mercato, dayAhead)
    for (const member of [duties.coordinator, duties.coach]) {
      await expect
        .poll(async () => dutyNoticeCount(request, member.token, 'duties.unfilled'), { timeout: 30_000 })
        .toBe(2)
    }
    expect(await dutyNoticeCount(request, duties.g2.token, 'duties.unfilled')).toBe(0)

    // Help for Bufet goes to the eligible people not on it.
    const help = await requestHelp(request, duties.coach.token, bufet.id)
    expect(help.status, JSON.stringify(help.body)).toBe(200)
    expect(help.body?.recipientCount).toBe(2)
    for (const member of [duties.g2, duties.adult]) {
      await expect
        .poll(async () => dutyNoticeTypes(request, member.token), { timeout: 30_000 })
        .toContain('duties.help_requested')
    }
    expect(await dutyNoticeTypes(request, duties.g1.token)).not.toContain('duties.help_requested')
    expect(await dutyNoticeTypes(request, duties.other.token)).not.toContain('duties.help_requested')
    const again = await requestHelp(request, duties.coordinator.token, bufet.id)
    expect(again.status).toBe(429)
    expect(again.body?.code).toBe('duties_help_too_soon')
    expect(new Date(String(again.body?.nextAt)).getTime()).toBeGreaterThan(Date.now() + 5 * HOUR)
    expect((await requestHelp(request, duties.otherCoach.token, bufet.id)).status).toBe(404)
    expect((await requestHelp(request, duties.g1.token, bufet.id)).status).toBe(403)

    // The unfilled view and the counts.
    const coachView = await openDuties(request, duties.coach.token)
    expect(coachView.status, JSON.stringify(coachView.body)).toBe(200)
    expect(coachView.body?.items.map((row) => [row.name, row.free, row.canCoordinate])).toEqual([
      ['Bufet', 1, false],
      ['Stolik', 1, false],
    ])
    expect(coachView.body?.items[0]?.nextHelpRequestAt).not.toBeNull()
    expect(coachView.body?.items[1]?.nextHelpRequestAt).toBeNull()
    expect((await openDuties(request, duties.coordinator.token)).body?.items.every((row) => row.canCoordinate)).toBe(
      true,
    )
    expect((await openDuties(request, duties.otherCoach.token)).body?.items).toEqual([])
    expect((await openDuties(request, duties.g1.token)).status).toBe(403)
    expect((await freePlaceCounts(request, duties.coach.token, [occurrence])).body?.items).toEqual([
      { occurrenceId: occurrence, freePlaces: 2 },
    ])
    expect((await freePlaceCounts(request, duties.otherCoach.token, [occurrence])).body?.items).toEqual([])
    expect((await freePlaceCounts(request, duties.coach.token, ['not-an-id'])).status).toBe(400)

    // S-D2 in the browser: the coordinator sees both slots, Bufet waits for its next help request, the share text
    // names no volunteer; no duties read is refused.
    const refused: string[] = []
    page.on('response', (response) => {
      if (response.url().includes('/api/duties/') && response.status() >= 400) {
        refused.push(`${String(response.status())} ${response.url()}`)
      }
    })
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, duties.coordinator.userId, duties.coordinator.email)
    await page.goto('/club/duties/open')
    const slots = page.getByTestId('duties-unfilled-slot')
    await expect(slots).toHaveCount(2)
    const bufetRow = page.locator(`[data-testid="duties-unfilled-slot"][data-slot-id="${bufet.id}"]`)
    await expect(bufetRow.getByTestId('duties-help-request')).toBeDisabled()
    await expect(bufetRow.getByTestId('duties-help-wait')).toBeVisible()
    const stolikRow = page.locator(`[data-testid="duties-unfilled-slot"][data-slot-id="${stolik.id}"]`)
    await expect(stolikRow.getByTestId('duties-help-request')).toBeEnabled()
    await page.getByTestId('duties-open-share').click()
    const text = await page.getByTestId('duties-share-text').inputValue()
    expect(text).toContain('Bufet')
    expect(text).toContain('Stolik')
    expect(text).toContain(`/club/occurrences/${occurrence}`)
    for (const name of ['Anna', 'Kowalska', 'Ewa', 'Mazur', 'Adam']) expect(text).not.toContain(name)
    await page.keyboard.press('Escape')

    for (const locale of ['en', 'pl'] as const) {
      await page
        .context()
        .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL || 'http://localhost:3000' }])
      await page.goto('/club/duties/open')
      await expect(page.getByTestId('duties-unfilled-slot')).toHaveCount(2)
      await expectNoPageOverflow(page, 375)
      await prepareForAccessibilityScan(page)
      const violations = await scanInColorSchemes(page, testInfo, `unfilled duties ${locale}`, async () => {
        await expect(page.getByTestId('duties-unfilled-slot')).toHaveCount(2)
      })
      expect(violations).toEqual({})
    }

    // Stolik's help request from the page.
    await stolikRow.getByTestId('duties-help-request').click()
    await expect(page.getByTestId('duties-open-live')).not.toHaveText('')
    await expect(stolikRow.getByTestId('duties-help-wait')).toBeVisible()

    // The coach's session list shows the free places of the match.
    await switchBrowserUser(page, request, club, duties.coach.userId, duties.coach.email)
    await page.goto('/club/calendar?range=upcoming')
    const card = page.locator(`[data-testid="calendar-item"][data-item-id="${occurrence}"]`)
    await expect(card.getByTestId('duties-row-badge')).toHaveText(
      uiText('duties.badge.free', { exact: true, params: { count: 2 } }),
    )
    for (const locale of ['en', 'pl'] as const) {
      await page
        .context()
        .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL || 'http://localhost:3000' }])
      await page.goto('/club/calendar?range=upcoming')
      await expect(card.getByTestId('duties-row-badge')).toBeVisible()
      await expectNoPageOverflow(page, 375)
      const violations = await scanInColorSchemes(page, testInfo, `duties badge ${locale}`, async () => {
        await expect(card.getByTestId('duties-row-badge')).toBeVisible()
      })
      expect(violations).toEqual({})
    }
    expect(refused).toEqual([])

    // #1174: roster staff without a grant of the session — another team's coach assigned to a Żaki session — find its
    // unfilled slot in the view and the badge, as they get its "still unfilled" notice; the first match stays hidden.
    const friendly = await createMatch(request, club, {
      groupId: duties.zaki,
      placeId: duties.place,
      coachPersonId: duties.otherCoach.personId,
      day: addDays(duties.day, 1),
      name: 'Sparing',
    })
    const kawa = await slotOn(request, duties.otherCoach.token, {
      occurrenceId: friendly.occurrence,
      name: 'Kawa',
      capacity: 1,
    })
    const rosterView = await openDuties(request, duties.otherCoach.token)
    expect(rosterView.status, JSON.stringify(rosterView.body)).toBe(200)
    expect(rosterView.body?.items.map((row) => [row.slotId, row.occurrenceId, row.canCoordinate])).toEqual([
      [kawa.id, friendly.occurrence, false],
    ])
    expect(
      (await freePlaceCounts(request, duties.otherCoach.token, [occurrence, friendly.occurrence])).body?.items,
    ).toEqual([{ occurrenceId: friendly.occurrence, freePlaces: 1 }])
  } finally {
    await club.cleanup()
  }
})
