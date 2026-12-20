import { expect, test, type APIRequestContext } from '@playwright/test'
import {
  addDays,
  cancelOccurrence,
  createEvent,
  getOccurrence,
  placeSessionsThroughService,
  scheduleFor,
  zoneInstant,
  type CodedError,
} from '../_fixtures/activities'
import { OPTIMISTIC_LOCK_HEADER, calendarDate, call, createClub, type Club } from '../_fixtures/club'
import { cancelClubEvent, clubEventId, partIds, readClubEvent } from '../_fixtures/club-events'

// Issue #1781: a session records when it was cancelled. The single-session cancel and the club event cancel (which
// cancels its planned future part sessions) set `cancelled_at` to the command time; the restore clears it. The DI read
// `activities.placeSessions.plannedSessions` returns it as `cancelledAt` with `include: ['cancelled']` (null for a
// planned session); the default read returns the same planned entries as before, each with `cancelledAt: null`.
// Many clubs: club B's place asked in club A's scope returns nothing, and club B's own read shows only its session.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

const ENTRY_KEYS = [
  'activityId',
  'activityName',
  'cancelledAt',
  'coachPersonId',
  'date',
  'endAt',
  'groupId',
  'groupName',
  'id',
  'needsReschedule',
  'placeId',
  'sectionId',
  'startAt',
  'status',
]

async function oneOff(
  request: APIRequestContext,
  club: Club,
  input: { groupId: string; placeId: string; name: string; date: string; start: string; end: string },
): Promise<string> {
  const created = await createEvent(request, club.adminToken, {
    groupId: input.groupId,
    type: 'other',
    name: input.name,
    placeId: input.placeId,
    startsAt: zoneInstant(input.date, input.start),
    endsAt: zoneInstant(input.date, input.end),
  })
  expect(created.status, `POST /api/activities/events ${JSON.stringify(created.body)}`).toBe(201)
  return String(created.body?.occurrenceId)
}

async function cancel(request: APIRequestContext, club: Club, id: string): Promise<void> {
  const current = await getOccurrence(request, club.adminToken, id)
  const result = await cancelOccurrence(request, club.adminToken, id, 'Boisko zamknięte', current.body?.updatedAt)
  expect(result.status, JSON.stringify(result.body)).toBe(200)
}

async function restore(request: APIRequestContext, club: Club, id: string): Promise<void> {
  const current = await getOccurrence(request, club.adminToken, id)
  const result = await call<CodedError>(request, 'POST', `/api/activities/occurrences/${id}/restore`, club.adminToken, {
    data: { reason: 'Boisko jednak wolne' },
    headers: current.body?.updatedAt ? { [OPTIMISTIC_LOCK_HEADER]: current.body.updatedAt } : {},
  })
  expect(result.status, JSON.stringify(result.body)).toBe(200)
}

test('ISSUE-1781 a cancelled session carries when it was cancelled; a restore clears it; another club sees nothing', async ({
  request,
}) => {
  const clubA = await createClub(request, 'issue-1781-club-a')
  try {
    const clubB = await createClub(request, 'issue-1781-club-b')
    try {
      const scopeA = { tenantId: clubA.tenant.tenantId, organizationId: clubA.tenant.organizationId }
      const scopeB = { tenantId: clubB.tenant.tenantId, organizationId: clubB.tenant.organizationId }
      const { pitch, zaki, orliki } = await scheduleFor(request, clubA)
      const day = addDays(calendarDate(), 3)
      const window = { start: zoneInstant(day, '00:00'), end: zoneInstant(addDays(day, 1), '00:00') }

      // A club event at the pitch with a Żaki part (its session takes the event's place), and three one-off sessions.
      const eventId = await clubEventId(request, clubA.adminToken, {
        name: 'Dzień sportu',
        sectionId: null,
        placeId: pitch,
      })
      const part = await partIds(request, clubA.adminToken, eventId, {
        title: 'Turniej Żaków',
        groupId: zaki,
        startsAt: zoneInstant(day, '09:00'),
        endsAt: zoneInstant(day, '11:00'),
      })
      const partSession = String(part.occurrenceId)
      expect(part.occurrenceId).toBeTruthy()
      const kept = await oneOff(request, clubA, {
        groupId: zaki,
        placeId: pitch,
        name: 'Trening Żaków',
        date: day,
        start: '13:00',
        end: '14:00',
      })
      const cancelled = await oneOff(request, clubA, {
        groupId: orliki,
        placeId: pitch,
        name: 'Trening Orlików',
        date: day,
        start: '15:00',
        end: '16:00',
      })
      const restored = await oneOff(request, clubA, {
        groupId: zaki,
        placeId: pitch,
        name: 'Trening wieczorny',
        date: day,
        start: '17:00',
        end: '18:00',
      })

      // The default read before any cancellation: every session planned, none with a cancellation time.
      const beforeAll = placeSessionsThroughService(scopeA, { placeIds: [pitch], ...window })
      expect(beforeAll.map((entry) => entry.id)).toEqual([partSession, kept, cancelled, restored])
      for (const entry of beforeAll) {
        expect(Object.keys(entry).sort()).toEqual(ENTRY_KEYS)
        expect(entry).toMatchObject({ status: 'planned', cancelledAt: null })
      }

      // The single-session cancel sets the time; a cancel and restore leaves none.
      const cancelFrom = Date.now()
      await cancel(request, clubA, cancelled)
      await cancel(request, clubA, restored)
      const cancelTo = Date.now()
      await restore(request, clubA, restored)
      // The club event cancel cancels its planned future part session with the same time.
      const event = await readClubEvent(request, clubA.adminToken, eventId)
      const eventFrom = Date.now()
      const eventCancel = await cancelClubEvent(request, clubA.adminToken, eventId, 'Burza', event.body?.updatedAt)
      const eventTo = Date.now()
      expect(eventCancel.status, JSON.stringify(eventCancel.body)).toBe(200)
      expect(eventCancel.body).toMatchObject({ status: 'cancelled', cancelledSessions: 1 })

      const withCancelled = placeSessionsThroughService(scopeA, {
        placeIds: [pitch],
        ...window,
        include: ['cancelled'],
      })
      expect(withCancelled.map((entry) => [entry.id, entry.status])).toEqual([
        [partSession, 'cancelled'],
        [kept, 'planned'],
        [cancelled, 'cancelled'],
        [restored, 'planned'],
      ])
      const byId = new Map(withCancelled.map((entry) => [entry.id, entry]))
      const cancelledAt = Date.parse(String(byId.get(cancelled)?.cancelledAt))
      expect(cancelledAt).toBeGreaterThanOrEqual(cancelFrom - 1000)
      expect(cancelledAt).toBeLessThanOrEqual(cancelTo + 1000)
      const partCancelledAt = Date.parse(String(byId.get(partSession)?.cancelledAt))
      expect(partCancelledAt).toBeGreaterThanOrEqual(eventFrom - 1000)
      expect(partCancelledAt).toBeLessThanOrEqual(eventTo + 1000)
      expect(byId.get(kept)?.cancelledAt).toBeNull()
      expect(byId.get(restored)?.cancelledAt).toBeNull()

      // The default read: the planned entries only, exactly as the read with the option returns them.
      const plannedOnly = placeSessionsThroughService(scopeA, { placeIds: [pitch], ...window })
      expect(plannedOnly).toEqual(withCancelled.filter((entry) => entry.status === 'planned'))
      for (const entry of plannedOnly) expect(Object.keys(entry).sort()).toEqual(ENTRY_KEYS)

      // Many clubs: club B's cancelled session at its own place is not in club A's read, and B reads only its own.
      const { pitch: pitchB, zaki: zakiB } = await scheduleFor(request, clubB)
      const sessionB = await oneOff(request, clubB, {
        groupId: zakiB,
        placeId: pitchB,
        name: 'Trening B',
        date: day,
        start: '13:00',
        end: '14:00',
      })
      await cancel(request, clubB, sessionB)
      expect(placeSessionsThroughService(scopeA, { placeIds: [pitchB], ...window, include: ['cancelled'] })).toEqual([])
      const readB = placeSessionsThroughService(scopeB, {
        placeIds: [pitch, pitchB],
        ...window,
        include: ['cancelled'],
      })
      expect(readB.map((entry) => entry.id)).toEqual([sessionB])
      expect(readB[0]?.cancelledAt).not.toBeNull()
    } finally {
      await clubB.cleanup()
    }
  } finally {
    await clubA.cleanup()
  }
})
