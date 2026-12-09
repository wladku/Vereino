import { expect, test } from '@playwright/test'
import { addDays, zoneInstant } from '../_fixtures/activities'
import { call, createClub } from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { rentalPitch, staffCalendar, type CodedError } from '../_fixtures/facilities'
import { signedInStaff } from '../_fixtures/groups'
import {
  SERIES_API,
  cancelSeriesFrom,
  firstTuesday,
  listSeries,
  postSeries,
  quoteSeries,
  readSeries,
  seriesBody,
  seriesCounts,
  tuesdays,
} from '../_fixtures/rental-series'

// Issue #1243, season rentals spec phase 1, TEST-SR06 (REQ-SR01–REQ-SR04, REQ-SR06, *Users, Permissions, and Scope*,
// D-034): another club's administrator gets 404 for a series id and 422 for a place of club A — like an unknown id —
// and writes nothing; a coach without `facilities.rentals.manage` gets 403 on every series route. Since the owner
// decision on #1313 the facility attendant handles the series of their places like one-off rentals: the list holds
// only their places' series, the read answers without billing details, quote, save (without billing details; with
// them 403 `scope_denied`) and cancel-from work; the attendant of another place gets 403 `scope_denied` on read,
// quote, save and cancel-from and an empty list. The series' dates stay on the attendant's calendar like any rental.
test.describe.configure({ timeout: 400_000 })

function refused(result: { status: number; body: CodedError | null }, statuses: number[], label: string) {
  expect(statuses, `${label} ${JSON.stringify(result.body)}`).toContain(result.status)
}

test('TEST-SR06 series isolation: club B ids answer like unknown ids; coach refused; attendant scoped to their places', async ({
  request,
}) => {
  const club = await createClub(request, 'test-sr06-season-a')
  const other = await createClub(request, 'test-sr06-season-b')
  try {
    const admin = club.adminToken
    const setup = await rentalPitch(request, club)
    const first = firstTuesday()
    const pattern = tuesdays(setup.pitch, first, 2)
    const created = await postSeries(request, admin, seriesBody(pattern))
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const seriesId = String(created.body?.id)
    const unknown = '00000000-0000-4000-8000-000000000000'
    const before = await seriesCounts(club.tenant.organizationId)

    // Club B's administrator: 404 for the series id (as for an unknown id), 422 for club A's place (as unknown).
    const foreign = other.adminToken
    for (const id of [seriesId, unknown]) {
      refused(await readSeries(request, foreign, id), [404], `read ${id}`)
      refused(await cancelSeriesFrom(request, foreign, id, { fromDate: first }), [404], `cancel ${id}`)
    }
    for (const placeId of [setup.pitch, unknown]) {
      const quote = await quoteSeries(request, foreign, { ...pattern, placeId })
      refused(quote, [422], `quote ${placeId}`)
      expect(quote.body?.code).toBe('facilities_reference_invalid')
      const save = await postSeries(request, foreign, seriesBody({ ...pattern, placeId }))
      refused(save, [422], `save ${placeId}`)
    }
    const foreignList = await listSeries(request, foreign)
    expect(foreignList.status, JSON.stringify(foreignList.body)).toBe(200)
    expect(foreignList.body?.items?.map((item) => item.id)).toEqual([])
    expect(await seriesCounts(club.tenant.organizationId)).toEqual(before)

    // A coach (no `facilities.rentals.manage`): refused everywhere.
    const coach = await signedInStaff(request, club, { firstName: 'Marek', lastName: 'Trener', role: 'coach' })
    refused(await listSeries(request, coach.token), [403], 'coach list')
    refused(await readSeries(request, coach.token, seriesId), [403], 'coach read')
    refused(await quoteSeries(request, coach.token, pattern), [403], 'coach quote')
    refused(await postSeries(request, coach.token, seriesBody(pattern)), [403], 'coach save')
    refused(await cancelSeriesFrom(request, coach.token, seriesId, { fromDate: first }), [403], 'coach cancel')
    expect(await seriesCounts(club.tenant.organizationId)).toEqual(before)

    // The attendant of another place (Boisko B): 403 `scope_denied` on the pitch's series, an empty list.
    const pitchB = await createStructure(request, admin, 'places', { name: 'Boisko B', kind: 'pitch' })
    const outsider = await signedInStaff(request, club, {
      firstName: 'Ewa',
      lastName: 'Gospodyni',
      role: 'facility_operator',
      placeId: pitchB,
    })
    for (const [label, result] of [
      ['read', await readSeries(request, outsider.token, seriesId)],
      ['quote', await quoteSeries(request, outsider.token, pattern)],
      ['save', await postSeries(request, outsider.token, seriesBody(pattern))],
      ['cancel', await cancelSeriesFrom(request, outsider.token, seriesId, { fromDate: first })],
    ] as const) {
      refused(result, [403], `outsider ${label}`)
      expect(result.body?.code, `outsider ${label}`).toBe('scope_denied')
    }
    const outsiderList = await listSeries(request, outsider.token)
    expect(outsiderList.status, JSON.stringify(outsiderList.body)).toBe(200)
    expect(outsiderList.body?.items ?? []).toEqual([])
    expect(await seriesCounts(club.tenant.organizationId)).toEqual(before)

    // The attendant of the pitch (#1313): lists and reads its series without billing details, quotes, saves without
    // billing details (with them 403 `scope_denied`) and cancels from a date.
    const billed = await postSeries(
      request,
      admin,
      seriesBody(tuesdays(setup.pitch, addDays(first, 21), 1), {
        billingName: 'KS Sąsiedzi sp. z o.o.',
        billingAddress: 'ul. Przykładowa 1, 00-001 Miasto',
        needsInvoice: true,
      }),
    )
    expect(billed.status, JSON.stringify(billed.body)).toBe(201)
    const billedId = String(billed.body?.id)
    const attendant = await signedInStaff(request, club, {
      firstName: 'Adam',
      lastName: 'Gospodarz',
      role: 'facility_operator',
      placeId: setup.pitch,
    })
    const attendantList = await listSeries(request, attendant.token)
    expect(attendantList.status, JSON.stringify(attendantList.body)).toBe(200)
    expect(attendantList.body?.items?.map((item) => item.id).sort()).toEqual([seriesId, billedId].sort())
    const elsewhere = await listSeries(request, attendant.token, `?placeId=${pitchB}`)
    expect(elsewhere.status, JSON.stringify(elsewhere.body)).toBe(200)
    expect(elsewhere.body?.items ?? []).toEqual([])
    const read = await call<CodedError & Record<string, unknown>>(
      request,
      'GET',
      `${SERIES_API}/${billedId}`,
      attendant.token,
    )
    expect(read.status, JSON.stringify(read.body)).toBe(200)
    expect(read.body).toMatchObject({
      billingName: null,
      billingAddress: null,
      billingTaxId: null,
      needsInvoice: false,
    })
    const adminRead = await call<CodedError & Record<string, unknown>>(
      request,
      'GET',
      `${SERIES_API}/${billedId}`,
      admin,
    )
    expect(adminRead.body).toMatchObject({ billingName: 'KS Sąsiedzi sp. z o.o.', needsInvoice: true })

    const own = tuesdays(setup.pitch, addDays(first, 28), 2)
    const quote = await quoteSeries(request, attendant.token, own)
    expect(quote.status, JSON.stringify(quote.body)).toBe(200)
    const withBilling = await postSeries(request, attendant.token, seriesBody(own, { billingName: 'Firma' }))
    refused(withBilling, [403], 'attendant save with billing')
    expect(withBilling.body?.code).toBe('scope_denied')
    const saved = await postSeries(request, attendant.token, seriesBody(own))
    expect(saved.status, JSON.stringify(saved.body)).toBe(201)
    const cancelled = await cancelSeriesFrom(request, attendant.token, String(saved.body?.id), {
      fromDate: addDays(first, 28),
    })
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200)
    expect(cancelled.body?.cancelled).toHaveLength(2)

    // The attendant still sees the series' dates on the calendar of their pitch, as rentals.
    const calendar = await staffCalendar(
      request,
      attendant.token,
      `placeId=${setup.pitch}&from=${encodeURIComponent(zoneInstant(first, '00:00'))}&to=${encodeURIComponent(
        zoneInstant(addDays(first, 8), '00:00'),
      )}`,
    )
    expect(calendar.status, JSON.stringify(calendar.body)).toBe(200)
    const rentals = (calendar.body?.entries ?? []).filter((entry) => entry.kind === 'rental')
    expect(rentals.map((entry) => entry.start).sort()).toEqual(
      [zoneInstant(first, '19:30'), zoneInstant(addDays(first, 7), '19:30')].sort(),
    )
  } finally {
    await other.cleanup()
    await club.cleanup()
  }
})
