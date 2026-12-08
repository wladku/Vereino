import { expect, test } from '@playwright/test'
import { addDays, zoneInstant } from '../_fixtures/activities'
import { createClub } from '../_fixtures/club'
import { emailsTo } from '../_fixtures/communication'
import { getRental, listRentals, postClosure } from '../_fixtures/facilities'
import { uniqueAddress } from '../_fixtures/messaging'
import { getCharge } from '../_fixtures/payments'
import { publicPitch } from '../_fixtures/public-places'
import { cancelByLink, latestEmail, rentalLinkRows } from '../_fixtures/rental-links'
import {
  firstTuesday,
  postSeries,
  readSeries,
  seriesBillingColumns,
  seriesBody,
  seriesCounts,
  seriesIdsOf,
  tuesdays,
} from '../_fixtures/rental-series'
import { uiTextIn } from '../_fixtures/ui-text'

// Issue #1243, season rentals spec phase 1, TEST-SR02 (REQ-SR02, REQ-SR05, AC-SR02, AC-SR05, DD-SR02, DD-SR08): a
// season of four Tuesdays with one closed week. Saved without skipping, the whole save is refused (409 with the date)
// and nothing is written; saved with the closed date skipped, three ordinary `requested` rentals share the series id,
// each with its own amount, deadlines and charge, and the closed date becomes an exception of the series. The renter
// gets exactly one e-mail — no per-date summary, as the rental events carry `seriesBulk` — listing the three dates
// with their own cancellation links; one link cancels its own date only. The renter's billing details (REQ-SR06) are
// checked (an invalid NIP answers 422 at the field), stored encrypted on the series and copied to every date.
test.describe.configure({ timeout: 400_000 })

/** The longest fixed part of a Polish catalog text (the club's language, which a staff entry's e-mails use). */
function pl(key: string): string {
  return uiTextIn('pl', key)
    .split(/{[^}]+}/)
    .reduce((longest, part) => (part.length > longest.length ? part : longest), '')
}

test('TEST-SR02 series create: all-or-nothing with skips, one rental per date, one e-mail with every link', async ({
  request,
}) => {
  const club = await createClub(request, 'test-sr02-season-create')
  try {
    const admin = club.adminToken
    const slug = `test-sr02-${club.tenant.organizationId.slice(0, 8)}`
    const setup = await publicPitch(request, club, slug)
    // Four Tuesdays three weeks ahead, clear of what `publicPitch` books in the next two weeks.
    const first = firstTuesday(22)
    const closed = addDays(first, 7)
    const closure = await postClosure(request, admin, {
      placeId: setup.pitch,
      startsAt: zoneInstant(closed, '00:00'),
      endsAt: zoneInstant(addDays(closed, 1), '00:00'),
      reason: 'snow',
    })
    expect(closure.status, JSON.stringify(closure.body)).toBe(201)
    const renter = uniqueAddress('renter-sr02')
    const body = seriesBody(tuesdays(setup.pitch, first, 4), { contactEmail: renter })
    const before = await seriesCounts(club.tenant.organizationId)

    // Not skipped: 409 naming the closed date, nothing written.
    const refused = await postSeries(request, admin, body)
    expect(refused.status, JSON.stringify(refused.body)).toBe(409)
    expect(refused.body?.code).toBe('rental_series_conflict')
    expect(refused.body?.dates).toEqual([{ date: closed, issues: ['place_closed'] }])
    expect(await seriesCounts(club.tenant.organizationId)).toEqual(before)

    // Billing details (REQ-SR06): an invalid NIP is refused at the field, nothing written.
    const billing = {
      billingName: 'Firma Sezonowa sp. z o.o.',
      billingAddress: 'ul. Sportowa 2, 00-002 Warszawa',
      billingTaxId: 'PL 123-456-32-18',
      needsInvoice: true,
    }
    const badNip = await postSeries(request, admin, { ...body, skipDates: [closed], ...billing, billingTaxId: '123' })
    expect(badNip.status, JSON.stringify(badNip.body)).toBe(422)
    expect(badNip.body?.code).toBe('billing_details_invalid')
    expect(await seriesCounts(club.tenant.organizationId)).toEqual(before)

    // Skipped: three rentals, one series.
    const created = await postSeries(request, admin, { ...body, skipDates: [closed], ...billing })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const seriesId = String(created.body?.id)
    const rentalIds = created.body?.rentalIds ?? []
    expect(rentalIds).toHaveLength(3)
    const links = await seriesIdsOf(rentalIds)
    for (const id of rentalIds) expect(links.get(id)).toBe(seriesId)
    const listed = await listRentals(request, admin, `&seriesId=${seriesId}`)
    expect(listed.map((row) => row.id).sort()).toEqual([...rentalIds].sort())
    const starts = [first, addDays(first, 14), addDays(first, 21)].map((date) => zoneInstant(date, '19:30'))
    for (const row of listed) {
      expect(row.status).toBe('requested')
      expect(row.amount).toBe(25_000)
      expect(row.seriesId).toBe(seriesId)
      // Every date carries the series' billing details, so the billing list finds it.
      expect(row).toMatchObject({ ...billing, billingTaxId: '1234563218' })
      expect(starts).toContain(row.startsAt)
      // R05: free cancellation up to 24 h before; the payment deadline 3 days before (no agreement).
      expect(Date.parse(String(row.cancellationDeadline))).toBe(Date.parse(row.startsAt) - 24 * 3_600_000)
      expect(Date.parse(String(row.paymentDeadline))).toBe(Date.parse(row.startsAt) - 3 * 86_400_000)
      if (row.chargeId) expect((await getCharge(request, admin, row.chargeId)).status).toBe('open')
    }
    const series = await readSeries(request, admin, seriesId)
    expect(series.status, JSON.stringify(series.body)).toBe(200)
    expect(series.body).toMatchObject({ status: 'active', exdates: [closed], datesLeft: 3 })
    expect(series.body?.totals).toEqual({ total: 75_000, open: 75_000 })
    expect(series.body).toMatchObject({ ...billing, billingTaxId: '1234563218' })
    const stored = await seriesBillingColumns(seriesId)
    expect(stored.needs_invoice).toBe(true)
    for (const [column, plain] of [
      [stored.billing_name, billing.billingName],
      [stored.billing_address, billing.billingAddress],
      [stored.billing_tax_id, '1234563218'],
    ] as const) {
      expect(column, 'an encrypted column holds ciphertext').toBeTruthy()
      expect(column).not.toBe(plain)
    }

    // One e-mail for the series, no per-date summary; every date with its own link.
    const mail = await latestEmail(renter, pl('facilities.email.rentalSeries.confirmedSubject'))
    expect(emailsTo(renter, pl('facilities.email.rentalSeries.confirmedSubject'))).toHaveLength(1)
    expect(emailsTo(renter, pl('facilities.email.rentalSummary.subject'))).toHaveLength(0)
    expect(mail.text).toContain(pl('facilities.email.rentalSeries.cancellationRule'))
    expect(mail.text).toMatch(/750[.,]00/)
    const cancelLinks = mail.links.filter((href) => href.includes(`/p/${slug}/rentals/cancel/`))
    expect(cancelLinks).toHaveLength(3)
    for (const id of rentalIds) expect(await rentalLinkRows(id)).toHaveLength(1)

    // One link cancels its own date only, with its usual per-date e-mail.
    const token = decodeURIComponent(new URL(cancelLinks[0]).pathname.split('/').pop() ?? '')
    const cancelled = await cancelByLink(token)
    expect(cancelled.status, cancelled.text).toBe(200)
    expect(cancelled.body).toEqual({ status: 'cancelled_free' })
    const statuses = await Promise.all(rentalIds.map(async (id) => (await getRental(request, admin, id)).status))
    expect(statuses.filter((status) => status === 'cancelled_free')).toHaveLength(1)
    expect(statuses.filter((status) => status === 'requested')).toHaveLength(2)
    await latestEmail(renter, pl('facilities.email.rentalCancelled.subject'))
    expect((await readSeries(request, admin, seriesId)).body?.datesLeft).toBe(2)
  } finally {
    await club.cleanup()
  }
})
