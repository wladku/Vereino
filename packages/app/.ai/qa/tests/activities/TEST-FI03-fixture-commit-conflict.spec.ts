import { expect, test } from '@playwright/test'
import { addDays, nextWeekday, scheduleFor, zoneInstant } from '../_fixtures/activities'
import { calendarDate, createClub } from '../_fixtures/club'
import { postInternalBooking } from '../_fixtures/facilities'
import { commitFixtures, fixtureCsv, matchesOf, polishDate, previewOk, rowOf } from '../_fixtures/fixture-import'
import { createGroup } from '../_fixtures/groups'

// TEST-FI03 (fixture import spec REQ-FI03, DD-FI07; phase 1, #1853): the preview shows two `new` home matches; a
// facility booking then takes the slot of one of them. The commit checks the conflicts again under the schedule
// lock and answers 409 `fixture_conflict` naming the row, and writes nothing; a new preview shows that row as a
// `conflict` with the booking.
test.describe.configure({ timeout: 600_000 })

test('TEST-FI03 a booking added after the preview makes the commit answer 409 fixture_conflict and write nothing', async ({
  request,
}) => {
  const club = await createClub(request, 'test-fi03')
  try {
    const admin = club.adminToken
    const { academy, pitch, coordinator } = await scheduleFor(request, club)
    const seniors = await createGroup(request, admin, { sectionId: academy, name: 'Seniorzy', kind: 'team' })
    const first = nextWeekday(addDays(calendarDate(), 7), 'SA')
    const second = addDays(first, 7)
    const file = fixtureCsv([
      [polishDate(first), '16:00', 'KS Victoria', 'Sparta Lipno', 'Boisko A', '1'],
      [polishDate(second), '16:00', 'KS Victoria', 'LKS Brzoza', 'Boisko A', '2'],
    ])

    const preview = await previewOk(request, coordinator, file, { groupId: seniors })
    expect(preview.counts).toMatchObject({ new: 2 })

    const booking = await postInternalBooking(request, admin, {
      placeId: pitch,
      startsAt: zoneInstant(second, '15:00'),
      endsAt: zoneInstant(second, '17:00'),
      sectionId: academy,
      purpose: 'Turniej orlików',
    })
    expect(booking.status, JSON.stringify(booking.body)).toBe(201)

    const committed = await commitFixtures(request, coordinator, seniors, preview)
    expect(committed.status, JSON.stringify(committed.body)).toBe(409)
    expect(committed.body?.code).toBe('fixture_conflict')
    expect(committed.body?.conflicts?.map((conflict) => conflict.rowNo)).toEqual([3])
    expect(await matchesOf(request, admin, seniors)).toEqual([])

    const again = await previewOk(request, coordinator, file, { groupId: seniors })
    expect(rowOf(again, 2)).toMatchObject({ classification: 'new' })
    const conflictRow = rowOf(again, 3)
    expect(conflictRow).toMatchObject({ classification: 'conflict', wouldBe: 'new', conflict: { kind: 'place' } })
    expect(conflictRow.conflict?.blocks?.length).toBe(1)
    expect(again.counts).toMatchObject({ new: 1, conflict: 1 })
  } finally {
    await club.cleanup()
  }
})
