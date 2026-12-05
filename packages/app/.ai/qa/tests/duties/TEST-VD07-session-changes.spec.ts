import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import {
  addDays,
  cancelOccurrence,
  deleteActivity,
  getOccurrence,
  listActivities,
  listOccurrences,
  moveOccurrence,
  safeDay,
  updateActivity,
  weekdayOf,
} from '../_fixtures/activities'
import { call, createClub } from '../_fixtures/club'
import { create } from '../_fixtures/club-structure'
import { createMatch } from '../_fixtures/lifts'
import { dbRow, dutiesClubFor, dutyNoticeTypes, signUp, slotOn, type DutiesClub } from '../_fixtures/duties'

// TEST-VD07 (volunteer duty spec REQ-VD07; #1126): slots on sessions S1, S2, S3 and on the two sessions of a weekly
// series, each with a volunteer. S1 is cancelled → its slot is cancelled and the volunteer told; S2 moves by +1 hour →
// its slot shifts by the same offset and the volunteer is told; S3 gets another place → its volunteer is told; the
// series' time is edited → both slots shift; the series is deleted → both slots are cancelled; a slot whose start passed
// refuses writes with 409 `duties_slot_closed`.
test.describe.configure({ timeout: 600_000 })

const HOUR = 3_600_000

async function slotRow(id: string) {
  return dbRow<{ status: string; starts_at: Date; moved_at: Date | null }>(
    'select status, starts_at, moved_at from duties_slots where id = $1',
    [id],
  )
}

async function weeklySeries(request: APIRequestContext, duties: DutiesClub, day: string) {
  const series = await call<{ id?: string }>(request, 'POST', '/api/activities/activities', duties.club.adminToken, {
    data: {
      groupId: duties.zaki,
      name: 'Trening z dyżurem',
      type: 'training',
      placeId: duties.place,
      coachPersonId: duties.coach.personId,
      recurrenceRule: `FREQ=WEEKLY;BYDAY=${weekdayOf(day)};UNTIL=${addDays(day, 8).replace(/-/g, '')}`,
      startsOn: day,
      startTime: '18:00',
      endTime: '19:00',
    },
  })
  expect(series.status, JSON.stringify(series.body)).toBe(201)
  const sessions = await listOccurrences(request, duties.club.adminToken, `&activityId=${String(series.body?.id)}`)
  expect(sessions.items).toHaveLength(2)
  return { activity: String(series.body?.id), sessions: sessions.items.map((item) => item.id) }
}

test('TEST-VD07 cancelled, moved and changed sessions carry their duty slots along', async ({ request }) => {
  const club = await createClub(request, 'test-vd07-session-changes')
  try {
    const duties = await dutiesClubFor(request, club)
    const admin = club.adminToken
    const base = { groupId: duties.zaki, placeId: duties.place, coachPersonId: duties.coach.personId }
    const s1 = duties.occurrence
    const s2 = (await createMatch(request, club, { ...base, day: safeDay(undefined, 6), name: 'Mecz 2' })).occurrence
    const s3 = (await createMatch(request, club, { ...base, day: safeDay(undefined, 8), name: 'Mecz 3' })).occurrence
    const series = await weeklySeries(request, duties, safeDay(undefined, 10))
    const slots: Record<string, string> = {}
    for (const [key, occurrenceId] of [
      ['s1', s1],
      ['s2', s2],
      ['s3', s3],
      ['w1', series.sessions[0]],
      ['w2', series.sessions[1]],
    ] as const) {
      slots[key] = (await slotOn(request, duties.coach.token, { occurrenceId, name: 'Bufet', capacity: 2 })).id
      expect((await signUp(request, duties.g1.token, slots[key])).status).toBe(201)
    }

    // S1 cancelled: its slot is cancelled, the volunteer told.
    const s1Row = await getOccurrence(request, admin, s1)
    const cancelled = await cancelOccurrence(request, admin, s1, 'Boisko zamknięte', s1Row.body?.updatedAt)
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200)
    await expect.poll(async () => (await slotRow(slots.s1))?.status, { timeout: 30_000 }).toBe('cancelled')
    await expect
      .poll(async () => dutyNoticeTypes(request, duties.g1.token), { timeout: 30_000 })
      .toContain('duties.cancelled')

    // S2 moved by +1 h: the slot shifts by the same offset, the cut-off is lifted, the volunteer told.
    const s2Row = await getOccurrence(request, admin, s2)
    const s2Start = new Date(String(s2Row.body?.startAt)).getTime()
    const s2End = new Date(String(s2Row.body?.endAt)).getTime()
    const before = (await slotRow(slots.s2))?.starts_at
    const moved = await moveOccurrence(
      request,
      admin,
      s2,
      { startAt: new Date(s2Start + HOUR).toISOString(), endAt: new Date(s2End + HOUR).toISOString() },
      s2Row.body?.updatedAt,
    )
    expect(moved.status, JSON.stringify(moved.body)).toBe(200)
    await expect
      .poll(async () => new Date(String((await slotRow(slots.s2))?.starts_at)).getTime(), { timeout: 30_000 })
      .toBe(new Date(String(before)).getTime() + HOUR)
    expect((await slotRow(slots.s2))?.moved_at).not.toBeNull()
    await expect
      .poll(async () => dutyNoticeTypes(request, duties.g1.token), { timeout: 30_000 })
      .toContain('duties.moved')

    // S3 at another place: the volunteer is told.
    const pitchB = await create(request, admin, 'places', { name: 'Boisko B', kind: 'pitch', capacityGroups: 2 })
    const s3Row = await getOccurrence(request, admin, s3)
    const replaced = await moveOccurrence(request, admin, s3, { placeId: pitchB }, s3Row.body?.updatedAt)
    expect(replaced.status, JSON.stringify(replaced.body)).toBe(200)
    await expect
      .poll(async () => dutyNoticeTypes(request, duties.g1.token), { timeout: 30_000 })
      .toContain('duties.place_changed')
    expect((await slotRow(slots.s3))?.status).toBe('open')

    // The series' time edited: both slots shift by +1 h.
    const w1Before = new Date(String((await slotRow(slots.w1))?.starts_at)).getTime()
    const w2Before = new Date(String((await slotRow(slots.w2))?.starts_at)).getTime()
    const activity = (await listActivities(request, admin, `&groupId=${duties.zaki}`)).items.find(
      (item) => item.id === series.activity,
    )
    expect(activity).toBeTruthy()
    const edited = await updateActivity(
      request,
      admin,
      { id: series.activity, startTime: '19:00', endTime: '20:00' },
      (activity as { updatedAt?: string }).updatedAt,
    )
    expect(edited.status, JSON.stringify(edited.body)).toBe(200)
    await expect
      .poll(async () => new Date(String((await slotRow(slots.w1))?.starts_at)).getTime(), { timeout: 30_000 })
      .toBe(w1Before + HOUR)
    expect(new Date(String((await slotRow(slots.w2))?.starts_at)).getTime()).toBe(w2Before + HOUR)

    // The series deleted: both slots cancelled.
    const deleted = await deleteActivity(request, admin, series.activity, edited.body?.updatedAt)
    expect(deleted.status, JSON.stringify(deleted.body)).toBe(200)
    for (const key of ['w1', 'w2']) {
      await expect.poll(async () => (await slotRow(slots[key]))?.status, { timeout: 30_000 }).toBe('cancelled')
    }

    // A slot whose start passed: writes are refused.
    await withClient((client) =>
      client.query(
        `update activities_occurrences set start_at = now() - interval '10 minutes', end_at = now() + interval '80 minutes' where id = $1`,
        [s3],
      ),
    )
    await withClient((client) =>
      client.query(`update duties_slots set starts_at = now() - interval '10 minutes' where id = $1`, [slots.s3]),
    )
    const closed = await signUp(request, duties.g2.token, slots.s3)
    expect(closed.status).toBe(409)
    expect(closed.body?.code).toBe('duties_slot_closed')
  } finally {
    await club.cleanup()
  }
})
