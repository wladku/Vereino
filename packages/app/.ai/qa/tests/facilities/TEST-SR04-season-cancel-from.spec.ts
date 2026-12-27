import { expect, test } from '@playwright/test'
import { decryptedActionLogs } from '../_fixtures/action-log-rows'
import { addDays } from '../_fixtures/activities'
import { createClub } from '../_fixtures/club'
import { emailsTo } from '../_fixtures/communication'
import { confirmRental, getRental, rentalPitch } from '../_fixtures/facilities'
import { uniqueAddress } from '../_fixtures/messaging'
import { getCharge } from '../_fixtures/payments'
import { latestEmail, passCancellationDeadline } from '../_fixtures/rental-links'
import {
  cancelSeriesFrom,
  firstTuesday,
  postSeries,
  readSeries,
  seriesBody,
  tuesdays,
} from '../_fixtures/rental-series'
import { uiTextIn } from '../_fixtures/ui-text'

// Issue #1243, season rentals spec phase 1, TEST-SR04 (REQ-SR03, AC-SR03, J-SR02, DD-SR10): "cancel from date" on a
// season of three Tuesdays. From the second date: the second, past its stored free-cancellation deadline, becomes
// `cancelled_late` (its charge forfeited); the third, already paid, `cancelled_free` with the warning `charge_paid`;
// the first is untouched and the series stays active. From the first date: the first is cancelled and the series
// becomes `cancelled`. Each action sends the renter one e-mail and no per-date cancellation e-mail; a call with
// nothing left answers 409 `rental_series_nothing_to_cancel`. The audit entries of both actions store no redo input:
// the raw input holds the free-text reason sent to the renter (#1664, #1295).
test.describe.configure({ timeout: 400_000 })

function pl(key: string): string {
  return uiTextIn('pl', key)
    .split(/{[^}]+}/)
    .reduce((longest, part) => (part.length > longest.length ? part : longest), '')
}

test('TEST-SR04 cancel from date: free and late per date, paid warning, one e-mail, derived status', async ({
  request,
}) => {
  const club = await createClub(request, 'test-sr04-season-cancel')
  try {
    const admin = club.adminToken
    const setup = await rentalPitch(request, club)
    const first = firstTuesday()
    const renter = uniqueAddress('renter-sr04')
    const created = await postSeries(
      request,
      admin,
      seriesBody(tuesdays(setup.pitch, first, 3), { contactEmail: renter }),
    )
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const seriesId = String(created.body?.id)
    const series = await readSeries(request, admin, seriesId)
    const [one, two, three] = (series.body?.dates ?? []).map((date) => date.rentalId)
    expect([one, two, three].every(Boolean)).toBe(true)
    // The third date is paid (and so confirmed); the second is past its free-cancellation deadline.
    await confirmRental(request, admin, three)
    await passCancellationDeadline(two)

    const fromSecond = await cancelSeriesFrom(request, admin, seriesId, {
      fromDate: addDays(first, 7),
      reason: 'Koniec sezonu',
    })
    expect(fromSecond.status, JSON.stringify(fromSecond.body)).toBe(200)
    expect(fromSecond.body?.cancelled).toEqual([
      { rentalId: two, status: 'cancelled_late' },
      { rentalId: three, status: 'cancelled_free' },
    ])
    const paid = (await getRental(request, admin, three)).chargeId
    if (paid) expect(fromSecond.body?.warnings).toEqual([{ rentalId: three, code: 'charge_paid' }])
    expect(fromSecond.body?.cancelledAt).toBeNull()
    expect((await getRental(request, admin, one)).status).toBe('requested')
    const late = await getRental(request, admin, two)
    expect(late.decisionReason).toBe('Koniec sezonu')
    if (late.chargeId) expect((await getCharge(request, admin, late.chargeId)).status).toBe('forfeited')
    if (paid) expect((await getCharge(request, admin, paid)).status).toBe('paid')
    const active = await readSeries(request, admin, seriesId)
    expect(active.body).toMatchObject({ status: 'active', datesLeft: 1, cancelledAt: null })

    const fromFirst = await cancelSeriesFrom(request, admin, seriesId, { fromDate: first })
    expect(fromFirst.status, JSON.stringify(fromFirst.body)).toBe(200)
    expect(fromFirst.body?.cancelled).toEqual([{ rentalId: one, status: 'cancelled_free' }])
    expect(fromFirst.body?.cancelledAt).toBeTruthy()
    const firstCharge = (await getRental(request, admin, one)).chargeId
    if (firstCharge) expect((await getCharge(request, admin, firstCharge)).status).toBe('cancelled')
    const cancelled = await readSeries(request, admin, seriesId)
    expect(cancelled.body).toMatchObject({ status: 'cancelled', datesLeft: 0 })
    expect(cancelled.body?.totals?.total).toBe((cancelled.body?.dates ?? []).find((d) => d.rentalId === two)?.amount)

    // Nothing left: 409.
    const again = await cancelSeriesFrom(request, admin, seriesId, { fromDate: first })
    expect(again.status, JSON.stringify(again.body)).toBe(409)
    expect(again.body?.code).toBe('rental_series_nothing_to_cancel')

    const cancelEntries = (await decryptedActionLogs(club.tenant.tenantId, seriesId)).filter(
      (row) => row.commandId === 'facilities.rental_series.cancel_from',
    )
    expect(cancelEntries).toHaveLength(2)
    for (const row of cancelEntries) expect(row.commandPayload, row.id).toBeNull()

    // One e-mail per action, none per date.
    const subject = pl('facilities.email.rentalSeries.cancelledSubject')
    await latestEmail(renter, subject, 2)
    const mails = emailsTo(renter, subject)
    expect(mails).toHaveLength(2)
    expect(mails.some((mail) => mail.text.includes(pl('facilities.email.rentalSeries.cancelledLate')))).toBe(true)
    expect(emailsTo(renter, pl('facilities.email.rentalCancelled.subject'))).toHaveLength(0)
  } finally {
    await club.cleanup()
  }
})
