import { expect, test } from '@playwright/test'
import { addDays, createEvent, weekdayOf, zoneInstant } from '../_fixtures/activities'
import { calendarDate, createClub } from '../_fixtures/club'
import {
  phoneRental,
  postClosure,
  postEntryBan,
  postInternalBooking,
  postRental,
  rentalPitch,
  runRequestProbe,
} from '../_fixtures/facilities'
import { endRate, firstTuesday, quoteSeries, seriesCounts, tuesdays } from '../_fixtures/rental-series'

// Issue #1243, season rentals spec phase 1, TEST-SR01 (REQ-SR01, AC-SR01, DD-SR09): the series quote lists every
// Tuesday of a pattern with its result and writes nothing. On the rental pitch: a closure, a club booking, another
// rental, a club session and a rate that ends mid-season each name their own issue on their date, with the
// conflicting entry; an online request on hold makes its date free with the warning `pending_request`; a slot past
// the closing time is `place_closed`, a start in the past `rental_start_past`, a banned renter `entry_ban_active`;
// the pattern's own limits answer 422.
test.describe.configure({ timeout: 400_000 })

const ISO_WEEKDAY: Record<string, number> = { MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6, SU: 7 }

test('TEST-SR01 series quote: per-date issues, the pending-request warning, nothing written', async ({ request }) => {
  const club = await createClub(request, 'test-sr01-season-quote')
  try {
    const admin = club.adminToken
    const setup = await rentalPitch(request, club)
    const first = firstTuesday()
    const day = (week: number) => addDays(first, week * 7)

    // Week 1 closed, week 2 a club booking, week 3 another rental, week 4 a request on hold, week 6 a club session;
    // the external rate ends after week 4, so weeks 5 and 6 have none.
    const closure = await postClosure(request, admin, {
      placeId: setup.pitch,
      startsAt: zoneInstant(day(1), '00:00'),
      endsAt: zoneInstant(day(2), '00:00'),
      reason: 'snow',
    })
    expect(closure.status, JSON.stringify(closure.body)).toBe(201)
    const booking = await postInternalBooking(request, admin, {
      placeId: setup.pitch,
      startsAt: zoneInstant(day(2), '19:30'),
      endsAt: zoneInstant(day(2), '20:30'),
      sectionId: setup.academy,
      purpose: 'Zebranie zarządu',
    })
    expect(booking.status, JSON.stringify(booking.body)).toBe(201)
    const rental = await postRental(
      request,
      admin,
      phoneRental(setup.pitch, setup.neighbours, zoneInstant(day(3), '20:00')),
    )
    expect(rental.status, JSON.stringify(rental.body)).toBe(201)
    const held = runRequestProbe(club, {
      op: 'seed',
      placeId: setup.pitch,
      startsAt: zoneInstant(day(4), '19:30'),
      endsAt: zoneInstant(day(4), '21:00'),
    })
    expect(held.id).toBeTruthy()
    const session = await createEvent(request, admin, {
      groupId: setup.zaki,
      type: 'tournament',
      name: 'Turniej sezonowy',
      placeId: setup.pitch,
      startsAt: zoneInstant(day(6), '19:30'),
      endsAt: zoneInstant(day(6), '21:00'),
    })
    expect(session.status, JSON.stringify(session.body)).toBe(201)
    await endRate(request, admin, setup.pitch, 'external_commercial', addDays(day(4), 1))
    const before = await seriesCounts(club.tenant.organizationId)

    const quote = await quoteSeries(request, admin, tuesdays(setup.pitch, first, 7))
    expect(quote.status, JSON.stringify(quote.body)).toBe(200)
    const dates = quote.body?.dates ?? []
    expect(dates.map((date) => date.date)).toEqual([0, 1, 2, 3, 4, 5, 6].map(day))
    const codes = (index: number) => dates[index]?.issues.map((issue) => issue.code)
    const kinds = (index: number) => dates[index]?.issues.flatMap((issue) => (issue.conflicts ?? []).map((c) => c.kind))
    expect(codes(0)).toEqual([])
    expect(dates[0]?.amount).toBe(25_000)
    expect(dates[0]?.startsAt).toBe(zoneInstant(day(0), '19:30'))
    expect(dates[0]?.endsAt).toBe(zoneInstant(day(0), '21:00'))
    expect(codes(1)).toEqual(['place_closed'])
    expect(kinds(1)).toEqual(['closure'])
    expect(dates[1]?.issues[0]?.conflicts?.[0]?.id).toBe(closure.body?.id)
    expect(codes(2)).toEqual(['rental_conflict'])
    expect(kinds(2)).toEqual(['booking'])
    expect(codes(3)).toEqual(['rental_conflict'])
    expect(kinds(3)).toEqual(['rental'])
    // The request on hold does not occupy: free, with the warning.
    expect(codes(4)).toEqual([])
    expect(dates[4]?.warnings).toEqual(['pending_request'])
    expect(dates.filter((date) => date.warnings.length > 0)).toHaveLength(1)
    expect(codes(5)).toEqual(['rental_rate_missing'])
    expect(dates[5]?.amount).toBeNull()
    expect(codes(6)).toEqual(['rental_rate_missing', 'rental_conflict'])
    expect(kinds(6)).toEqual(['session'])
    expect(quote.body?.totals).toEqual({ dates: 7, free: 2, amount: 50_000 })

    // Past the closing time (22:00 on weekdays): every date is closed, without conflicts.
    const late = await quoteSeries(request, admin, { ...tuesdays(setup.pitch, day(2), 2, '21:00'), units: 2 })
    expect(late.status, JSON.stringify(late.body)).toBe(200)
    expect(late.body?.dates?.map((date) => date.issues)).toEqual([
      [{ code: 'place_closed' }],
      [{ code: 'place_closed' }],
    ])

    // A start in the past.
    const yesterday = calendarDate(-1)
    const past = await quoteSeries(request, admin, {
      ...tuesdays(setup.pitch, yesterday, 1, '10:00'),
      weekdays: [ISO_WEEKDAY[weekdayOf(yesterday)]],
    })
    expect(past.status, JSON.stringify(past.body)).toBe(200)
    expect(past.body?.dates?.[0]?.issues.map((issue) => issue.code)).toContain('rental_start_past')

    // A renter with an entry ban in force.
    const ban = await postEntryBan(request, admin, {
      placeId: setup.pitch,
      subjectType: 'institution',
      subjectId: setup.banned,
      startsOn: calendarDate(),
      reason: 'Zniszczenia',
    })
    expect(ban.status, JSON.stringify(ban.body)).toBe(201)
    const banned = await quoteSeries(request, admin, {
      ...tuesdays(setup.pitch, first, 1),
      renterType: 'institution',
      renterId: setup.banned,
    })
    expect(banned.status, JSON.stringify(banned.body)).toBe(200)
    expect(banned.body?.dates?.[0]?.issues.map((issue) => issue.code)).toEqual(['entry_ban_active'])

    // The pattern's own limits (422 at their field).
    const noDay = await quoteSeries(request, admin, { ...tuesdays(setup.pitch, first, 2), weekdays: [] })
    expect(noDay.status, JSON.stringify(noDay.body)).toBe(422)
    expect(noDay.body?.code).toBe('rental_series_pattern_invalid')
    const fiveWeeks = await quoteSeries(request, admin, { ...tuesdays(setup.pitch, first, 2), interval: 5 })
    expect(fiveWeeks.body?.code).toBe('rental_series_pattern_invalid')
    const tooLong = await quoteSeries(request, admin, {
      ...tuesdays(setup.pitch, first, 1),
      endsOn: addDays(first, 301),
    })
    expect(tooLong.status, JSON.stringify(tooLong.body)).toBe(422)
    expect(tooLong.body?.code).toBe('rental_series_too_long')
    const tooMany = await quoteSeries(request, admin, {
      ...tuesdays(setup.pitch, first, 1),
      weekdays: [1, 2, 3, 4, 5, 6, 7],
      endsOn: addDays(first, 160),
    })
    expect(tooMany.body?.code).toBe('rental_series_too_long')
    const empty = await quoteSeries(request, admin, { ...tuesdays(setup.pitch, first, 1), exdates: [first] })
    expect(empty.status, JSON.stringify(empty.body)).toBe(422)
    expect(empty.body?.code).toBe('rental_series_empty')

    // Nothing was written by any quote.
    expect(await seriesCounts(club.tenant.organizationId)).toEqual(before)
  } finally {
    await club.cleanup()
  }
})
