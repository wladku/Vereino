import { expect, test } from '@playwright/test'
import {
  addDays,
  createEvent,
  getOccurrence,
  listOccurrences,
  nextWeekday,
  readNotifications,
  scheduleFor,
  zoneInstant,
} from '../_fixtures/activities'
import { birthDateTurning, calendarDate, call, createClub, createStaff, signInAs } from '../_fixtures/club'
import { postInternalBooking } from '../_fixtures/facilities'
import { commitFixtures, fixtureCsv, matchesOf, polishDate, previewOk, rowOf } from '../_fixtures/fixture-import'
import { addMembership, createGroup } from '../_fixtures/groups'

// TEST-054 (fixture import spec REQ-FI01, REQ-FI02, REQ-FI03; club spec REQ-039; phase 1, #1853): the coordinator of
// the football section imports the league template of the team "Seniorzy" — three future fixtures: a home match on a
// slot a facility booking holds, a home match, and an away match on the day of a match typed by hand against
// "Orzeł Wólka". The preview lists one `conflict` (with the booking), one `new` and one `adopted`; the commit creates
// one match, stamps the hand-typed one and leaves the conflict row out. Importing the same file again changes
// nothing (all `unchanged` but the conflict, no duplicate match); a file with one kick-off moved is `updated`, the
// session moves and the team's participant gets the usual moved notice.
test.describe.configure({ timeout: 600_000 })

test('TEST-054 fixture template import: preview, commit, re-import without duplicates, a changed time moves the session', async ({
  request,
}) => {
  const club = await createClub(request, 'test-054')
  try {
    const admin = club.adminToken
    const { academy, pitch, coordinator } = await scheduleFor(request, club)
    const seniors = await createGroup(request, admin, { sectionId: academy, name: 'Seniorzy', kind: 'team' })
    const today = calendarDate()
    const player = await createStaff(request, club, {
      firstName: 'Adam',
      lastName: 'Zawodnik',
      birthDate: birthDateTurning(24),
    })
    await addMembership(request, admin, {
      groupId: seniors,
      personId: player.personId,
      role: 'participant',
      validFrom: addDays(today, -30),
    })
    const playerToken = await signInAs(request, club, player.userId, player.email)

    const opponent = await call<{ id?: string }>(request, 'POST', '/api/groups/external-teams', admin, {
      data: { name: 'Orzeł Wólka' },
    })
    expect(opponent.status, JSON.stringify(opponent.body)).toBe(201)

    const first = nextWeekday(addDays(today, 7), 'SA')
    const second = addDays(first, 7)
    const third = addDays(first, 14)
    // A facility booking on the first fixture's slot.
    const booking = await postInternalBooking(request, admin, {
      placeId: pitch,
      startsAt: zoneInstant(first, '15:30'),
      endsAt: zoneInstant(first, '17:00'),
      sectionId: academy,
      purpose: 'Turniej orlików',
    })
    expect(booking.status, JSON.stringify(booking.body)).toBe(201)
    // The away match against "Orzeł Wólka" typed by hand on the third fixture's day.
    const typed = await createEvent(request, coordinator, {
      groupId: seniors,
      type: 'match',
      name: 'Orzeł Wólka – KS Victoria',
      opponentExternalTeamId: String(opponent.body?.id),
      venue: { name: 'Stadion Wólka', address: 'ul. Leśna 1, Wólka' },
      isAway: true,
      startsAt: zoneInstant(third, '15:00'),
      endsAt: zoneInstant(third, '17:00'),
    })
    expect(typed.status, JSON.stringify(typed.body)).toBe(201)

    const rows = (secondTime: string) => [
      [polishDate(first), '16:00', 'KS Victoria', 'LKS Brzoza', 'Boisko A', '1'],
      [polishDate(second), secondTime, 'KS Victoria', 'Sparta Lipno', 'Boisko A', '2'],
      [polishDate(third), '15:00', 'Orzeł Wólka', 'KS Victoria', 'Stadion Wólka', '3'],
    ]
    const file = fixtureCsv(rows('17:00'))

    // --- Preview: one conflict (the booking), one new, one adopted ---
    const preview = await previewOk(request, coordinator, file, { groupId: seniors })
    expect(preview.ourTeam).toBe('KS Victoria')
    expect(preview.homePlaceId).toBeNull()
    expect(preview.counts).toMatchObject({ conflict: 1, new: 1, adopted: 1 })
    const conflictRow = rowOf(preview, 2)
    expect(conflictRow).toMatchObject({ classification: 'conflict', wouldBe: 'new', conflict: { kind: 'place' } })
    expect(conflictRow.conflict?.blocks?.length).toBe(1)
    expect(conflictRow.stamp).toBeUndefined()
    expect(rowOf(preview, 3)).toMatchObject({
      classification: 'new',
      key: `v1|${second}|H|sparta lipno`,
      target: { placeId: pitch, isAway: false, opponent: 'Sparta Lipno', name: 'KS Victoria – Sparta Lipno' },
    })
    expect(rowOf(preview, 4)).toMatchObject({
      classification: 'adopted',
      existing: { activityId: String(typed.body?.id) },
      target: { isAway: true, venueName: 'Stadion Wólka', opponent: 'Orzeł Wólka' },
    })

    // --- Commit: one match created, the typed one stamped, the conflict row not created ---
    const committed = await commitFixtures(request, coordinator, seniors, preview)
    expect(committed.status, JSON.stringify(committed.body)).toBe(200)
    expect(committed.body).toMatchObject({ created: 1, adopted: 1, updated: 0, moved: 0, opponentsCreated: 1 })
    const matches = await matchesOf(request, admin, seniors)
    expect(matches).toHaveLength(2)
    const created = matches.find((item) => item.id === committed.body?.activityIds?.at(0))
    expect(created).toMatchObject({ name: 'KS Victoria – Sparta Lipno', placeId: pitch, description: '2' })
    const createdSession = (await listOccurrences(request, admin, `&activityId=${String(created?.id)}`)).items.at(0)
    expect(createdSession?.startAt).toBe(new Date(zoneInstant(second, '17:00')).toISOString())
    expect(createdSession?.endAt).toBe(new Date(zoneInstant(second, '19:00')).toISOString())

    // --- Re-import of the same file: all unchanged but the conflict, no duplicate ---
    const again = await previewOk(request, coordinator, file, { groupId: seniors, homePlaceId: pitch })
    expect(again.counts).toMatchObject({ conflict: 1, unchanged: 2 })
    expect(again.counts.new ?? 0).toBe(0)
    expect(again.counts.adopted ?? 0).toBe(0)
    expect(again.rows.filter((row) => row.stamp)).toEqual([])
    expect(await matchesOf(request, admin, seniors)).toHaveLength(2)

    // --- A file with the second kick-off moved: updated, the session moves, the player is told ---
    const changed = await previewOk(request, coordinator, fixtureCsv(rows('18:30')), { groupId: seniors })
    expect(changed.homePlaceId).toBe(pitch)
    expect(rowOf(changed, 3)).toMatchObject({
      classification: 'updated',
      changes: ['start', 'end'],
      existing: { occurrenceId: String(createdSession?.id) },
    })
    expect(changed.counts).toMatchObject({ updated: 1, unchanged: 1, conflict: 1 })
    const update = await commitFixtures(request, coordinator, seniors, changed)
    expect(update.status, JSON.stringify(update.body)).toBe(200)
    expect(update.body).toMatchObject({ created: 0, adopted: 0, updated: 1, moved: 0, opponentsCreated: 0 })
    const movedSession = await getOccurrence(request, admin, String(createdSession?.id))
    expect(movedSession.body?.startAt).toBe(new Date(zoneInstant(second, '18:30')).toISOString())
    expect(movedSession.body?.endAt).toBe(new Date(zoneInstant(second, '20:30')).toISOString())
    expect(await matchesOf(request, admin, seniors)).toHaveLength(2)
    await expect
      .poll(
        async () =>
          (
            await readNotifications(
              request,
              playerToken,
              `&type=activities.occurrence_moved&sourceEntityId=${String(createdSession?.id)}`,
            )
          ).length,
        { timeout: 60_000, message: 'the player gets the moved notice' },
      )
      .toBe(1)
  } finally {
    await club.cleanup()
  }
})
