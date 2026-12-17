import { expect, test } from '@playwright/test'
import { addDays, weekdayOf } from '../_fixtures/activities'
import {
  declare,
  familyFor,
  readAttendanceList,
  saveAttendanceList,
  startNow,
  upcoming,
  weeklySeries,
} from '../_fixtures/attendance'
import { calendarDate, createClub, createPerson } from '../_fixtures/club'
import { draftDocument, myDocuments, published } from '../_fixtures/club-documents'
import { addMembership } from '../_fixtures/groups'

// TEST-PD08 (participation declarations spec REQ-PD10, DD-PD10, Q-PD07; #1697): a missing confirmation is shown only.
// With a club-wide document published and nobody confirmed, a guardian declares attendance, the coach checks the session
// off and a new participant joins a group exactly as before — no `club_documents_*` code anywhere.
test.describe.configure({ timeout: 480_000 })

test('TEST-PD08 a missing confirmation blocks nothing', async ({ request }) => {
  const club = await createClub(request, 'test-pd08-show-only')
  try {
    const family = await familyFor(request, club)
    const admin = club.adminToken
    const today = calendarDate()
    const series = await weeklySeries(request, club, family.academyCoordinator.token, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening PD08',
      type: 'training',
      weekday: weekdayOf(addDays(today, 2)),
      start: '17:00',
      end: '18:30',
    })
    const id = await draftDocument(request, admin, {
      kind: 'membership',
      title: 'Deklaracja członkowska',
      scopeKind: 'club',
    })
    await published(request, admin, id)
    const mine = await myDocuments(request, family.guardian.token)
    expect(mine.body?.items.find((item) => item.id === id)?.awaiting).toBe(true)

    // Attendance declaration of the unconfirmed ward.
    const session = upcoming(series.sessions)[0]
    const declared = await declare(request, family.guardian.token, {
      occurrenceId: session.id,
      personId: family.younger.personId,
      declared: 'yes',
    })
    expect([200, 201], JSON.stringify(declared.body)).toContain(declared.status)

    // The coach checks the started session off.
    const lockToken = await startNow(request, club, session.id)
    const list = await readAttendanceList(request, family.coach.token, session.id)
    expect(list.status, JSON.stringify(list.body)).toBe(200)
    const saved = await saveAttendanceList(
      request,
      family.coach.token,
      session.id,
      { entries: [{ personId: family.younger.personId, actual: 'present' }] },
      lockToken,
    )
    expect(saved.status, JSON.stringify(saved.body)).toBe(200)

    // A new participant joins a group.
    const newcomer = await createPerson(request, admin, {
      firstName: 'Nowy',
      lastName: 'Uczestnik',
      birthDate: addDays(today, -3650),
    })
    await addMembership(request, admin, {
      groupId: family.zaki,
      personId: newcomer,
      role: 'participant',
      validFrom: today,
    })
    for (const body of [declared.body, saved.body]) expect(JSON.stringify(body)).not.toContain('club_documents_')
  } finally {
    await club.cleanup()
  }
})
