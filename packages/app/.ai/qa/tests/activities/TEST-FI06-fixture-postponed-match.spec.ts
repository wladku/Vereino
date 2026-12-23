import { expect, test } from '@playwright/test'
import {
  addDays,
  getOccurrence,
  listOccurrences,
  moveOccurrence,
  nextWeekday,
  readNotifications,
  scheduleFor,
  zoneInstant,
} from '../_fixtures/activities'
import { declare } from '../_fixtures/attendance'
import { birthDateTurning, calendarDate, createClub, createStaff, signInAs } from '../_fixtures/club'
import { commitFixtures, fixtureCsv, matchesOf, polishDate, previewOk, rowOf } from '../_fixtures/fixture-import'
import { addMembership, createGroup } from '../_fixtures/groups'

// TEST-FI06 (fixture import spec REQ-FI06, DD-FI12; phase 1, #1853): a postponed match. Two imported matches: the
// first one's session now lies in the past (D′), still planned and without attendance; the second one (D″) has a
// declaration. A new file has the first pairing on a later date D and the second pairing on another date: the first
// is `moved` (D′ → D) — no new match, the session moves, is re-keyed (a further import of the file is `unchanged`)
// and the player is told; the second is `new`, because attendance blocks moving a match.
test.describe.configure({ timeout: 600_000 })

test('TEST-FI06 a postponed match moves its planned session and is re-keyed; a match with attendance is imported as new', async ({
  request,
}) => {
  const club = await createClub(request, 'test-fi06')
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

    const first = nextWeekday(addDays(today, 7), 'SA')
    const second = addDays(first, 7)
    const later = addDays(first, 14)
    const other = addDays(first, 21)
    const initial = await previewOk(
      request,
      coordinator,
      fixtureCsv([
        [polishDate(first), '16:00', 'KS Victoria', 'Sparta Lipno', 'Boisko A', '1'],
        [polishDate(second), '16:00', 'KS Victoria', 'LKS Brzoza', 'Boisko A', '2'],
      ]),
      { groupId: seniors, homePlaceId: pitch },
    )
    const imported = await commitFixtures(request, coordinator, seniors, initial)
    expect(imported.status, JSON.stringify(imported.body)).toBe(200)
    expect(imported.body).toMatchObject({ created: 2 })
    const sessionOf = async (activityId: string) => {
      const session = (await listOccurrences(request, admin, `&activityId=${activityId}`)).items.at(0)
      if (!session) throw new Error(`[internal] the match ${activityId} has no session`)
      return session
    }
    const [firstMatch, secondMatch] = await Promise.all((imported.body?.activityIds ?? []).map(sessionOf))
    const sparta = [firstMatch, secondMatch].find((session) => String(session.startAt).startsWith(first)) ?? firstMatch
    const brzoza = sparta === firstMatch ? secondMatch : firstMatch

    // The first match was played late: its session now lies in the past (D′), still planned, no attendance.
    const hour = 60 * 60 * 1000
    const intoPast = await moveOccurrence(
      request,
      admin,
      sparta.id,
      {
        startAt: new Date(Date.now() - 50 * hour).toISOString(),
        endAt: new Date(Date.now() - 48 * hour).toISOString(),
      },
      sparta.updatedAt,
    )
    expect(intoPast.status, JSON.stringify(intoPast.body)).toBe(200)
    // The second match has a declaration.
    const declared = await declare(request, playerToken, {
      occurrenceId: brzoza.id,
      personId: player.personId,
      declared: 'yes',
    })
    expect(declared.status, JSON.stringify(declared.body)).toBe(201)
    const movedNotices = async () =>
      (await readNotifications(request, playerToken, `&type=activities.occurrence_moved&sourceEntityId=${sparta.id}`))
        .length
    // The move into the past was announced once already.
    await expect.poll(movedNotices, { timeout: 60_000 }).toBe(1)

    // The new file: the first pairing on D, the second on another date.
    const file = fixtureCsv([
      [polishDate(later), '16:00', 'KS Victoria', 'Sparta Lipno', 'Boisko A', '1'],
      [polishDate(other), '16:00', 'KS Victoria', 'LKS Brzoza', 'Boisko A', '2'],
    ])
    const preview = await previewOk(request, coordinator, file, { groupId: seniors })
    expect(rowOf(preview, 2)).toMatchObject({
      classification: 'moved',
      key: `v1|${later}|H|sparta lipno`,
      existing: { occurrenceId: sparta.id },
    })
    expect(rowOf(preview, 3)).toMatchObject({ classification: 'new', key: `v1|${other}|H|lks brzoza` })
    expect(preview.counts).toMatchObject({ moved: 1, new: 1 })

    const committed = await commitFixtures(request, coordinator, seniors, preview)
    expect(committed.status, JSON.stringify(committed.body)).toBe(200)
    expect(committed.body).toMatchObject({ created: 1, moved: 1, adopted: 0, updated: 0, opponentsCreated: 0 })
    expect(await matchesOf(request, admin, seniors)).toHaveLength(3)
    const moved = await getOccurrence(request, admin, sparta.id)
    expect(moved.body?.startAt).toBe(new Date(zoneInstant(later, '16:00')).toISOString())
    expect(moved.body?.status).toBe('planned')
    // The declared match stays where it was.
    expect((await getOccurrence(request, admin, brzoza.id)).body?.startAt).toBe(brzoza.startAt)
    await expect
      .poll(movedNotices, { timeout: 60_000, message: 'the player is told about the postponed match' })
      .toBe(2)

    // Re-keyed: the same file again is unchanged.
    const again = await previewOk(request, coordinator, file, { groupId: seniors })
    expect(rowOf(again, 2)).toMatchObject({ classification: 'unchanged', existing: { occurrenceId: sparta.id } })
    expect(rowOf(again, 3)).toMatchObject({ classification: 'unchanged' })
  } finally {
    await club.cleanup()
  }
})
