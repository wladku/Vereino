import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { createGuardianship } from '../_fixtures/people'
import { dutiesClubFor, dutiesMember, fairnessOf, release, signUp, slotOn } from '../_fixtures/duties'

// TEST-VD15 (volunteer duty spec REQ-VD15, VD-AC-15, VD-D06, Q-VD07; #1129): the section "Akademia piłkarska" holds
// four families — Anna Kowalska and Jan Kowalski, the two guardians of Ola (one family), the single parent Ewa Mazur,
// the adult participant Adam Dorosły and Olga Obca, guardian of an Orliki child, with no duty. Anna did one duty (its
// window moved into the past), Jan has one ahead, Adam did one, Ewa was released from hers. The coordinator's fairness
// view lists the four families, the zero row included, fewest done first; a coach and a guardian are refused (403), a
// foreign section reads as unknown (404), a period of over 400 days is refused (400). In the browser at 375 px, en and
// pl, light and dark: the stacked list, the sort control, no overflow, axe-clean and no refused duties read.
test.describe.configure({ timeout: 600_000 })

/** Moves a sign-up's window an hour into the past: its duty counts as done. */
function markDone(signupId: string) {
  return withClient((client) =>
    client.query(
      `update duties_signups set slot_starts_at = now() - interval '2 hours', slot_ends_at = now() - interval '1 hour'
        where id = $1`,
      [signupId],
    ),
  )
}

test('TEST-VD15 the coordinator sees duties per family this season, zero rows included', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-vd15-fairness')
  try {
    const duties = await dutiesClubFor(request, club)
    const { occurrence, coach, coordinator, g1, g2, adult, c1 } = duties
    // Ola's second guardian: one family with Anna.
    const jan = await dutiesMember(request, club, { firstName: 'Jan', lastName: 'Kowalski', age: 43 }, 'duties-g1b')
    await createGuardianship(request, club.adminToken, {
      guardianPersonId: jan.personId,
      wardPersonId: c1,
      isPrimaryPayer: false,
      consents: { regulations: true },
      validFrom: calendarDate(-30),
    })
    const start = new Date(duties.occurrenceStartAt).getTime()
    const later = (hours: number) => new Date(start + hours * 3_600_000).toISOString()
    const kiosk = await slotOn(request, coach.token, { occurrenceId: occurrence, name: 'Bufet', capacity: 3 })
    const table = await slotOn(request, coach.token, {
      occurrenceId: occurrence,
      name: 'Stolik',
      capacity: 2,
      startsAt: later(3),
      endsAt: later(4),
    })
    const anna = await signUp(request, g1.token, kiosk.id)
    const adam = await signUp(request, adult.token, kiosk.id)
    const ewa = await signUp(request, g2.token, kiosk.id)
    const janDuty = await signUp(request, jan.token, table.id)
    for (const result of [anna, adam, ewa, janDuty]) expect(result.status, JSON.stringify(result.body)).toBe(201)
    await markDone(String(anna.body?.id))
    await markDone(String(adam.body?.id))
    const released = await release(request, coordinator.token, String(ewa.body?.id), String(ewa.body?.updatedAt))
    expect(released.status, JSON.stringify(released.body)).toBe(200)

    const view = await fairnessOf(request, coordinator.token)
    expect(view.status, JSON.stringify(view.body)).toBe(200)
    expect(view.body?.sectionId).toBe(duties.section)
    expect(view.body?.sections.map((section) => section.id)).toEqual([duties.section])
    expect(view.body?.items).toEqual([
      { familyLabel: 'Mazur', members: ['Ewa Mazur'], done: 0, upcoming: 0, swapped: 0, released: 1 },
      { familyLabel: 'Obca', members: ['Olga Obca'], done: 0, upcoming: 0, swapped: 0, released: 0 },
      { familyLabel: 'Dorosły', members: ['Adam Dorosły'], done: 1, upcoming: 0, swapped: 0, released: 0 },
      {
        familyLabel: 'Kowalska / Kowalski',
        members: ['Anna Kowalska', 'Jan Kowalski'],
        done: 1,
        upcoming: 1,
        swapped: 0,
        released: 0,
      },
    ])
    expect(view.body?.total).toBe(4)
    const season = view.body?.period
    expect(season?.from.endsWith('-09-01')).toBe(true)
    expect(season?.to.endsWith('-08-31')).toBe(true)
    expect((await fairnessOf(request, coordinator.token, `?sectionId=${duties.section}`)).body?.items).toHaveLength(4)

    // Nobody else reads it; a foreign section is unknown; a period over 400 days is refused.
    expect((await fairnessOf(request, coach.token)).status).toBe(403)
    expect((await fairnessOf(request, g1.token)).status).toBe(403)
    const foreign = await fairnessOf(request, coordinator.token, `?sectionId=${crypto.randomUUID()}`)
    expect(foreign.status).toBe(404)
    expect(foreign.body?.code).toBe('duties_section_not_found')
    const long = await fairnessOf(request, coordinator.token, '?from=2026-01-01&to=2027-02-05')
    expect(long.status).toBe(400)
    expect(long.body?.code).toBe('duties_period_invalid')
    // A past period without these duties: every family at zero.
    const past = await fairnessOf(request, coordinator.token, '?from=2020-01-01&to=2020-12-31')
    expect(past.status).toBe(200)
    expect(past.body?.items.every((row) => row.done + row.upcoming + row.released + row.swapped === 0)).toBe(true)

    // S-D4 in the browser.
    const refused: string[] = []
    page.on('response', (response) => {
      if (response.url().includes('/api/duties/') && response.status() >= 400) {
        refused.push(`${String(response.status())} ${response.url()}`)
      }
    })
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, coordinator.userId, coordinator.email)
    await page.goto('/club/duties')
    await page.getByTestId('duties-fairness-link').click()
    await expect(page).toHaveURL(/\/club\/duties\/fairness$/)
    const rows = page.getByTestId('duties-fairness-family')
    await expect(rows).toHaveCount(4)
    await expect(rows.first()).toContainText('Mazur')
    await expect(rows.nth(1).getByTestId('duties-fairness-none')).toBeVisible()
    await page.getByTestId('duties-fairness-sort-name').check()
    await expect(rows.first()).toContainText('Dorosły')

    for (const locale of ['en', 'pl'] as const) {
      await page
        .context()
        .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL || 'http://localhost:3000' }])
      await page.goto('/club/duties/fairness')
      await expect(page.getByTestId('duties-fairness-family')).toHaveCount(4)
      await expectNoPageOverflow(page, 375)
      await prepareForAccessibilityScan(page)
      const scan = await scanInColorSchemes(page, testInfo, `fairness ${locale}`, async () => {
        await expect(page.getByTestId('duties-fairness-list')).toBeVisible()
      })
      expect(scan).toEqual({})
    }
    expect(refused).toEqual([])
  } finally {
    await club.cleanup()
  }
})
