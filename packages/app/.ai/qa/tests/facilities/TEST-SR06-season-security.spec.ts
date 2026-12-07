import { expect, test } from '@playwright/test'
import { addDays, zoneInstant } from '../_fixtures/activities'
import { call, createClub } from '../_fixtures/club'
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

// Issue #1243, season rentals spec phase 1, TEST-SR06 (REQ-SR01–REQ-SR04, *Users, Permissions, and Scope*, D-034):
// another club's administrator gets 404 for a series id and 422 for a place of club A — like an unknown id — and
// writes nothing; a coach without `facilities.rentals.manage` gets 403 on every series route; the facility attendant,
// who manages one-off rentals on their place, gets 403 `scope_denied` on the series list, read, quote, save and
// cancel too, and still sees the series' dates on the calendar like any rental.
test.describe.configure({ timeout: 400_000 })

function refused(result: { status: number; body: CodedError | null }, statuses: number[], label: string) {
  expect(statuses, `${label} ${JSON.stringify(result.body)}`).toContain(result.status)
}

test('TEST-SR06 series isolation: club B ids answer like unknown ids; coach and attendant are refused', async ({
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

    // A coach (no `facilities.rentals.manage`) and the attendant of the pitch: refused everywhere.
    const coach = await signedInStaff(request, club, { firstName: 'Marek', lastName: 'Trener', role: 'coach' })
    const attendant = await signedInStaff(request, club, {
      firstName: 'Adam',
      lastName: 'Gospodarz',
      role: 'facility_operator',
      placeId: setup.pitch,
    })
    for (const [who, token, statuses] of [
      ['coach', coach.token, [403]],
      ['attendant', attendant.token, [403]],
    ] as const) {
      refused(await listSeries(request, token), [...statuses], `${who} list`)
      refused(await readSeries(request, token, seriesId), [...statuses], `${who} read`)
      refused(await quoteSeries(request, token, pattern), [...statuses], `${who} quote`)
      refused(await postSeries(request, token, seriesBody(pattern)), [...statuses], `${who} save`)
      refused(await cancelSeriesFrom(request, token, seriesId, { fromDate: first }), [...statuses], `${who} cancel`)
    }
    const attendantList = await call<CodedError>(request, 'GET', SERIES_API, attendant.token)
    expect(attendantList.body?.code).toBe('scope_denied')
    expect(await seriesCounts(club.tenant.organizationId)).toEqual(before)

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
