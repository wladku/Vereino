import { expect, test } from '@playwright/test'
import { addDays } from '../_fixtures/activities'
import { createClub } from '../_fixtures/club'
import { rentalPitch } from '../_fixtures/facilities'
import { firstTuesday, postSeries, quoteSeries, seriesBody, seriesCounts, tuesdays } from '../_fixtures/rental-series'

// TEST-AD12 (any-discipline spec phase 3, REQ-AD11, AC-AD07, DD-AD10; #1503), a regression: Dev Academy's facility
// rentals stay weekly-only after activities opted in to daily series. A rental series is a weekly pattern (ISO
// weekdays and every n-th week); a request that carries a daily rule instead is refused by the quote and by the save,
// and nothing is written. The same weekly pattern still quotes as before. (The facilities rule reads never pass the
// daily option: a stored `FREQ=DAILY` rule is unreadable to them — `facilities/lib/__tests__/rental-series.test.ts`.)
test.describe.configure({ timeout: 300_000 })

test('TEST-AD12 a rental series refuses a daily rule and keeps its weekly pattern', async ({ request }) => {
  const club = await createClub(request, 'test-ad12-rental-daily')
  try {
    const admin = club.adminToken
    const setup = await rentalPitch(request, club)
    const pattern = tuesdays(setup.pitch, firstTuesday(22), 3)
    const daily = { recurrenceRule: 'FREQ=DAILY;COUNT=3' }
    const before = await seriesCounts(club.tenant.organizationId)

    const quoted = await quoteSeries(request, admin, { ...pattern, ...daily })
    expect(quoted.status, JSON.stringify(quoted.body)).toBe(400)
    const saved = await postSeries(request, admin, seriesBody(pattern, daily))
    expect(saved.status, JSON.stringify(saved.body)).toBe(400)
    expect(await seriesCounts(club.tenant.organizationId)).toEqual(before)

    const weekly = await quoteSeries(request, admin, pattern)
    expect(weekly.status, JSON.stringify(weekly.body)).toBe(200)
    expect(weekly.body?.dates?.map((item) => item.date)).toEqual(
      [0, 7, 14].map((offset) => addDays(pattern.startsOn, offset)),
    )
  } finally {
    await club.cleanup()
  }
})
