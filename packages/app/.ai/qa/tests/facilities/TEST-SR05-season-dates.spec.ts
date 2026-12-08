import { expect, test } from '@playwright/test'
import { addDays, zoneInstant } from '../_fixtures/activities'
import { createClub } from '../_fixtures/club'
import { confirmRental, getRental, rentalAction, runRentalLifecycle } from '../_fixtures/facilities'
import { uniqueAddress } from '../_fixtures/messaging'
import { publicPitch } from '../_fixtures/public-places'
import { cancelByLink, latestEmail, previewCancel } from '../_fixtures/rental-links'
import { firstTuesday, postSeries, readSeries, seriesBody, seriesIdsOf, tuesdays } from '../_fixtures/rental-series'
import { uiTextIn } from '../_fixtures/ui-text'

// Issue #1243, season rentals spec phase 1, TEST-SR05 (REQ-SR04, AC-SR04, DD-SR01, DD-SR10): a date of a series is an
// ordinary rental. Moving one keeps it in the series and sends its own "moved" e-mail with a fresh link; the renter
// cancels another by the link of the series e-mail and gets that date's own cancellation e-mail; the rest are
// confirmed and closed as `done` by the lifecycle job. The series lists each date's status and turns `ended` once no
// date ahead holds its slot.
test.describe.configure({ timeout: 400_000 })

function pl(key: string): string {
  return uiTextIn('pl', key)
    .split(/{[^}]+}/)
    .reduce((longest, part) => (part.length > longest.length ? part : longest), '')
}

test('TEST-SR05 series dates: move, cancel by link, lifecycle, derived status ended', async ({ request }) => {
  const club = await createClub(request, 'test-sr05-season-dates')
  try {
    const admin = club.adminToken
    const slug = `test-sr05-${club.tenant.organizationId.slice(0, 8)}`
    const setup = await publicPitch(request, club, slug)
    const first = firstTuesday(22)
    const renter = uniqueAddress('renter-sr05')
    const created = await postSeries(
      request,
      admin,
      seriesBody(tuesdays(setup.pitch, first, 3), { contactEmail: renter }),
    )
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const seriesId = String(created.body?.id)
    const mail = await latestEmail(renter, pl('facilities.email.rentalSeries.confirmedSubject'))
    const series = await readSeries(request, admin, seriesId)
    const [one, two, three] = (series.body?.dates ?? []).map((date) => date.rentalId) as [string, string, string]

    // Move the first date by half an hour: still in the series, its own "moved" e-mail.
    const moved = await rentalAction(request, admin, one, 'move', { startsAt: zoneInstant(first, '20:00') })
    expect(moved.status, JSON.stringify(moved.body)).toBe(200)
    expect((await seriesIdsOf([one])).get(one)).toBe(seriesId)
    expect((await latestEmail(renter, pl('facilities.email.rentalMoved.subject'))).text).toContain('20:00')

    // The renter cancels the second date by its link from the series e-mail: that date's own e-mail.
    const secondStart = new Date(zoneInstant(addDays(first, 7), '19:30')).toISOString()
    const links = mail.links.filter((href) => href.includes('/rentals/cancel/'))
    expect(links).toHaveLength(3)
    const tokens = links.map((href) => decodeURIComponent(new URL(href).pathname.split('/').pop() ?? ''))
    let token = ''
    for (const candidate of tokens) {
      const preview = await previewCancel(candidate)
      if (preview.body?.startsAt === secondStart) token = candidate
    }
    expect(token).not.toBe('')
    const cancelled = await cancelByLink(token)
    expect(cancelled.status, cancelled.text).toBe(200)
    const second = await getRental(request, admin, two)
    expect(second.startsAt).toBe(secondStart)
    expect(second.status).toBe('cancelled_free')
    await latestEmail(renter, pl('facilities.email.rentalCancelled.subject'))
    expect((await seriesIdsOf([two])).get(two)).toBe(seriesId)

    // The rest confirmed and closed by the lifecycle job after the last date.
    await confirmRental(request, admin, one)
    await confirmRental(request, admin, three)
    const after = new Date(Date.parse(zoneInstant(addDays(first, 15), '12:00'))).toISOString()
    const job = runRentalLifecycle(club, after)
    expect(job.changedIds.sort()).toEqual([one, three].sort())
    const ended = await readSeries(request, admin, seriesId)
    expect(ended.body?.status).toBe('ended')
    expect(ended.body?.datesLeft).toBe(0)
    expect(Object.fromEntries((ended.body?.dates ?? []).map((date) => [date.rentalId, date.status]))).toEqual({
      [one]: 'done',
      [two]: 'cancelled_free',
      [three]: 'done',
    })
  } finally {
    await club.cleanup()
  }
})
