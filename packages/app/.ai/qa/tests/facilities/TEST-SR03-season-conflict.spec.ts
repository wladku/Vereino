import { expect, test } from '@playwright/test'
import { addDays, zoneInstant } from '../_fixtures/activities'
import { createClub } from '../_fixtures/club'
import { phoneRental, postRental, rentalPitch } from '../_fixtures/facilities'
import { firstTuesday, postSeries, quoteSeries, seriesBody, seriesCounts, tuesdays } from '../_fixtures/rental-series'

// Issue #1243, season rentals spec phase 1, TEST-SR03 (REQ-SR02, AC-SR02, DD-SR02, J-SR01 failure path): the quote
// finds every date free; another staff member then books one of them; the save — judged again under the occupancy
// lock — answers 409 `rental_series_conflict` naming that date and writes nothing. Skipping the taken date saves the
// rest.
test.describe.configure({ timeout: 300_000 })

test('TEST-SR03 series create refuses a date taken after the check, and writes nothing', async ({ request }) => {
  const club = await createClub(request, 'test-sr03-season-conflict')
  try {
    const admin = club.adminToken
    const setup = await rentalPitch(request, club)
    const first = firstTuesday()
    const taken = addDays(first, 14)
    const body = seriesBody(tuesdays(setup.pitch, first, 4))

    const quote = await quoteSeries(request, admin, tuesdays(setup.pitch, first, 4))
    expect(quote.status, JSON.stringify(quote.body)).toBe(200)
    expect(quote.body?.totals).toMatchObject({ dates: 4, free: 4 })

    const between = await postRental(
      request,
      admin,
      phoneRental(setup.pitch, setup.neighbours, zoneInstant(taken, '20:00')),
    )
    expect(between.status, JSON.stringify(between.body)).toBe(201)
    const before = await seriesCounts(club.tenant.organizationId)

    const refused = await postSeries(request, admin, body)
    expect(refused.status, JSON.stringify(refused.body)).toBe(409)
    expect(refused.body?.code).toBe('rental_series_conflict')
    expect(refused.body?.dates).toEqual([{ date: taken, issues: ['rental_conflict'] }])
    expect(await seriesCounts(club.tenant.organizationId)).toEqual(before)

    // Skipping the taken date saves the three others; a retry of the same save finds them taken.
    const saved = await postSeries(request, admin, { ...body, skipDates: [taken] })
    expect(saved.status, JSON.stringify(saved.body)).toBe(201)
    expect(saved.body?.rentalIds).toHaveLength(3)
    const retried = await postSeries(request, admin, { ...body, skipDates: [taken] })
    expect(retried.status, JSON.stringify(retried.body)).toBe(409)
    expect(retried.body?.dates?.map((date) => date.date)).toEqual([first, addDays(first, 7), addDays(first, 21)])
    expect(await seriesCounts(club.tenant.organizationId)).toEqual({
      rentals: before.rentals + 3,
      series: before.series + 1,
    })
  } finally {
    await club.cleanup()
  }
})
