import { expect, test, type APIRequestContext } from '@playwright/test'
import { addDays, createEvent, getOccurrence, moveOccurrence, nextWeekday, zoneInstant } from '../_fixtures/activities'
import { OPTIMISTIC_LOCK_HEADER, calendarDate, call, createClub } from '../_fixtures/club'
import {
  addPart,
  cancelClubEvent,
  cancelOpenPart,
  clubEventId,
  deletePart,
  examplePlaces,
  partIds,
  readClubEvent,
  updateClubEvent,
  updatePart,
  type ClubEventRecord,
} from '../_fixtures/club-events'
import { create as createStructure } from '../_fixtures/club-structure'
import { addMembership, createGroup, signedInStaff } from '../_fixtures/groups'
import { png, upload } from '../_fixtures/publication'

// #1972 (club events spec AC-T01, TEST-T16; groups and activities parity spec AC-A12): Ewa coordinates the fitness
// section of the same club. On the academy's club event she is refused (403) the event update and cancellation, a new
// part, the update, deletion and cancellation of a part, and the deletion of a file; she is refused the move of an
// ordinary academy session. Piotr, a coach without `activities.manage`, is refused every part route. After the refusals
// the event, its parts, its files and the session are unchanged (same `updatedAt`). Rafał, the academy's coordinator,
// then succeeds on the same calls.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

type FileView = { id: string; updatedAt: string }
type EventWithFiles = ClubEventRecord & { files?: FileView[]; description?: string | null }

async function eventState(request: APIRequestContext, token: string, eventId: string) {
  const read = await readClubEvent(request, token, eventId)
  expect(read.status, JSON.stringify(read.body)).toBe(200)
  const body = read.body as EventWithFiles
  return {
    status: body.status,
    description: body.description ?? null,
    updatedAt: body.updatedAt,
    parts: body.parts.map((part) => ({
      id: part.id,
      title: part.title,
      status: part.status,
      updatedAt: part.updatedAt,
    })),
    files: (body.files ?? []).map((file) => ({ id: file.id, updatedAt: file.updatedAt })),
  }
}

async function sessionState(request: APIRequestContext, token: string, id: string) {
  const read = await getOccurrence(request, token, id)
  expect(read.status, JSON.stringify(read.body)).toBe(200)
  const body = read.body as { startAt: string; endAt: string; status: string; updatedAt: string }
  return { startAt: body.startAt, endAt: body.endAt, status: body.status, updatedAt: body.updatedAt }
}

test('ISSUE-1972 a coordinator of another section and a coach change nothing of a section’s club event or session; its own coordinator does', async ({
  request,
}) => {
  const club = await createClub(request, 'issue-1972')
  try {
    const admin = club.adminToken
    const academy = await createStructure(request, admin, 'sections', { name: 'Akademia piłkarska' })
    const fitness = await createStructure(request, admin, 'sections', { name: 'Ogólnorozwojowe' })
    const orlik = await createGroup(request, admin, { sectionId: academy, name: 'Orlik młodszy', kind: 'team' })
    const trampkarz = await createGroup(request, admin, { sectionId: academy, name: 'Trampkarz', kind: 'team' })
    const { hall, salka } = await examplePlaces(request, club)
    const rafal = await signedInStaff(request, club, {
      firstName: 'Rafał',
      lastName: 'Malinowski',
      role: 'coordinator',
      sectionId: academy,
    })
    const ewa = await signedInStaff(request, club, {
      firstName: 'Ewa',
      lastName: 'Fit',
      role: 'coordinator',
      sectionId: fitness,
    })
    const piotr = await signedInStaff(request, club, { firstName: 'Piotr', lastName: 'Trener', role: 'coach' })
    await addMembership(request, admin, {
      groupId: orlik,
      personId: piotr.personId,
      role: 'coach',
      validFrom: '2020-01-01',
    })

    // --- The academy's club event: a group part, an open part and a poster; an ordinary academy session ---
    const saturday = nextWeekday(addDays(calendarDate(), 7), 'SA')
    const eventId = await clubEventId(request, rafal.token, {
      name: 'PRZYKŁAD CUP 2026',
      sectionId: academy,
      placeId: hall,
    })
    const groupPart = await partIds(request, rafal.token, eventId, {
      title: 'Turniej Orlika Młodszego',
      groupId: orlik,
      coachPersonId: piotr.personId,
      startsAt: zoneInstant(saturday, '09:00'),
      endsAt: zoneInstant(saturday, '12:00'),
    })
    const openPart = await partIds(request, rafal.token, eventId, {
      title: 'Turniej Drużyn – Seniorzy (16+)',
      groupId: null,
      startsAt: zoneInstant(saturday, '13:00'),
      endsAt: zoneInstant(saturday, '16:00'),
    })
    const filesPath = `/api/activities/club-events/${eventId}/files`
    const poster = await upload(request, rafal.token, filesPath, png([200, 40, 40], 32), { kind: 'poster' })
    expect(poster.status, JSON.stringify(poster.body)).toBe(201)
    const posterId = String(poster.body?.id)
    const created = await createEvent(request, admin, {
      groupId: trampkarz,
      type: 'other',
      name: 'Trening Trampkarza',
      placeId: salka,
      startsAt: zoneInstant(addDays(saturday, 2), '17:00'),
      endsAt: zoneInstant(addDays(saturday, 2), '18:30'),
    })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const sessionId = String(created.body?.occurrenceId)

    const before = await eventState(request, admin, eventId)
    expect(before.parts).toHaveLength(2)
    expect(before.files.map((file) => file.id)).toEqual([posterId])
    const sessionBefore = await sessionState(request, admin, sessionId)
    const partLock = (id: string) => before.parts.find((part) => part.id === id)?.updatedAt
    const posterLock = before.files[0]?.updatedAt
    const later = {
      startAt: zoneInstant(addDays(saturday, 2), '18:00'),
      endAt: zoneInstant(addDays(saturday, 2), '19:30'),
    }
    const newPart = {
      title: 'Turniej obcy',
      groupId: trampkarz,
      startsAt: zoneInstant(addDays(saturday, 1), '09:00'),
      endsAt: zoneInstant(addDays(saturday, 1), '11:00'),
    }

    // --- Ewa, coordinator of another section: 403 on every write ---
    const ewaRefusals: Array<[string, () => Promise<{ status: number; body: unknown }>]> = [
      [
        'event update',
        () => updateClubEvent(request, ewa.token, { id: eventId, description: 'Cudzy opis' }, before.updatedAt),
      ],
      ['event cancel', () => cancelClubEvent(request, ewa.token, eventId, 'Cudze odwołanie', before.updatedAt)],
      ['part create', () => addPart(request, ewa.token, eventId, newPart)],
      [
        'part update',
        () => updatePart(request, ewa.token, eventId, groupPart.id, { title: 'Cudzy tytuł' }, partLock(groupPart.id)),
      ],
      ['part delete', () => deletePart(request, ewa.token, eventId, groupPart.id, partLock(groupPart.id))],
      [
        'part cancel',
        () => cancelOpenPart(request, ewa.token, eventId, openPart.id, 'Cudze odwołanie', partLock(openPart.id)),
      ],
      [
        'file delete',
        () =>
          call(request, 'DELETE', `${filesPath}/${posterId}`, ewa.token, {
            headers: { [OPTIMISTIC_LOCK_HEADER]: posterLock },
          }),
      ],
      ['session move', () => moveOccurrence(request, ewa.token, sessionId, later, sessionBefore.updatedAt)],
    ]
    for (const [label, send] of ewaRefusals) {
      const refused = await send()
      expect(refused.status, `Ewa: ${label} ${JSON.stringify(refused.body)}`).toBe(403)
    }

    // --- Piotr, a coach without `activities.manage`: 403 on every part route ---
    const coachRefusals: Array<[string, () => Promise<{ status: number; body: unknown }>]> = [
      ['part create', () => addPart(request, piotr.token, eventId, newPart)],
      [
        'part update',
        () =>
          updatePart(request, piotr.token, eventId, groupPart.id, { title: 'Tytuł trenera' }, partLock(groupPart.id)),
      ],
      ['part delete', () => deletePart(request, piotr.token, eventId, groupPart.id, partLock(groupPart.id))],
      [
        'part cancel',
        () => cancelOpenPart(request, piotr.token, eventId, openPart.id, 'Choroba', partLock(openPart.id)),
      ],
    ]
    for (const [label, send] of coachRefusals) {
      const refused = await send()
      expect(refused.status, `Piotr: ${label} ${JSON.stringify(refused.body)}`).toBe(403)
    }

    // --- Nothing was written ---
    expect(await eventState(request, admin, eventId)).toEqual(before)
    expect(await sessionState(request, admin, sessionId)).toEqual(sessionBefore)

    // --- Control: Rafał, the academy's coordinator, succeeds on the same calls ---
    const edited = await updateClubEvent(
      request,
      rafal.token,
      { id: eventId, description: 'Halowy turniej piłki nożnej' },
      before.updatedAt,
    )
    expect(edited.status, JSON.stringify(edited.body)).toBe(200)
    const added = await addPart(request, rafal.token, eventId, newPart)
    expect(added.status, JSON.stringify(added.body)).toBe(201)
    const renamed = await updatePart(
      request,
      rafal.token,
      eventId,
      groupPart.id,
      { title: 'Turniej Orlika' },
      partLock(groupPart.id),
    )
    expect(renamed.status, JSON.stringify(renamed.body)).toBe(200)
    const cancelledOpen = await cancelOpenPart(
      request,
      rafal.token,
      eventId,
      openPart.id,
      'Brak drużyn',
      partLock(openPart.id),
    )
    expect(cancelledOpen.status, JSON.stringify(cancelledOpen.body)).toBe(200)
    const removedPart = await deletePart(request, rafal.token, eventId, groupPart.id, renamed.body?.updatedAt)
    expect(removedPart.status, JSON.stringify(removedPart.body)).toBe(200)
    const removedPoster = await call(request, 'DELETE', `${filesPath}/${posterId}`, rafal.token, {
      headers: { [OPTIMISTIC_LOCK_HEADER]: posterLock },
    })
    expect(removedPoster.status, JSON.stringify(removedPoster.body)).toBe(200)
    const moved = await moveOccurrence(request, rafal.token, sessionId, later, sessionBefore.updatedAt)
    expect(moved.status, JSON.stringify(moved.body)).toBe(200)
    expect(moved.body?.actingRole).toBe('coordinator')

    const after = await eventState(request, admin, eventId)
    expect(after.description).toBe('Halowy turniej piłki nożnej')
    expect(after.files).toEqual([])
    expect(after.parts.find((part) => part.id === groupPart.id)).toBeUndefined()
    expect(after.parts.find((part) => part.id === openPart.id)?.status).toBe('cancelled')
    expect(after.parts.find((part) => part.id === added.body?.id)?.title).toBe('Turniej obcy')
    const sessionAfter = await sessionState(request, admin, sessionId)
    expect(sessionAfter.startAt).not.toBe(sessionBefore.startAt)

    const cancelled = await cancelClubEvent(request, rafal.token, eventId, 'Hala zamknięta', after.updatedAt)
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200)
    expect(cancelled.body).toMatchObject({ status: 'cancelled' })
  } finally {
    await club.cleanup()
  }
})
