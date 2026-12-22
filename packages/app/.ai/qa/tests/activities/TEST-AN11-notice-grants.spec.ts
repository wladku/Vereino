import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays, weekdayOf } from '../_fixtures/activities'
import {
  createNotice,
  listNotices,
  previewNotice,
  readNotice,
  storedNote,
  updateNotice,
  withdrawNotice,
} from '../_fixtures/absence-notices'
import { familyFor, readAttendanceList, upcoming, weeklySeries } from '../_fixtures/attendance'
import { calendarDate, createClub } from '../_fixtures/club'
import { signedInStaff } from '../_fixtures/groups'

// Absence notices spec TEST-AN11 (REQ-AN06, REQ-AN07, DD-AN06, *Security*; #1420): the guardian reports an injury of
// Kuba (Żaki) with a note. The other family's guardian, the treasurer and the instructor of the pool group (another
// group) neither read nor change it, nor report for Kuba, nor preview — 403, and no refusal carries the category or the
// note. Kuba, the guardian and the coach of Żaki read it with the note; the coach's read is logged
// (`activities_contact_access_log`, purpose `absence_note`), the guardian's is not. The note is encrypted at rest. A
// coach's read names the session it came from, else the group, never the notice id (#1873).
test.describe.configure({ timeout: 300_000 })

type NoteRead = { acting_role: string; purpose: string; occurrence_id: string | null; group_id: string | null }

async function noteReads(tenantId: string, noticeId: string): Promise<NoteRead[]> {
  return withClient(async (client) => {
    const result = await client.query<NoteRead>(
      `select acting_role, purpose, occurrence_id, group_id from activities_contact_access_log
        where tenant_id = $1 and resource_kind = 'activities.absence_notice' and $2 = any(resource_ids)
        order by created_at, id`,
      [tenantId, noticeId],
    )
    return result.rows
  })
}

test('TEST-AN11 only the person, the guardians and the staff of the person’s groups reach a notice; staff note reads are logged', async ({
  request,
}) => {
  const club = await createClub(request, 'test-an11')
  try {
    const family = await familyFor(request, club)
    const today = calendarDate()
    const series = await weeklySeries(request, club, family.academyCoordinator.token, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening AN11',
      type: 'training',
      weekday: weekdayOf(addDays(today, 2)),
      start: '17:00',
      end: '18:30',
    })
    const session = upcoming(series.sessions)[0]
    const kuba = family.elder.personId
    const note = 'Uraz kolana na WF'
    const created = await createNotice(request, family.guardian.token, {
      personId: kuba,
      kind: 'range',
      startsOn: addDays(today, 1),
      endsOn: addDays(today, 8),
      category: 'injury',
      note,
    })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const id = String(created.body?.id)
    const stored = await storedNote(club.tenant.tenantId, id)
    expect(stored).not.toBeNull()
    expect(stored).not.toContain(note)

    const treasurer = await signedInStaff(request, club, {
      firstName: 'Tomasz',
      lastName: 'Skarbnik',
      role: 'treasurer',
    })
    const strangers = {
      otherGuardian: family.other.guardian.token,
      treasurer: treasurer.token,
      otherGroupCoach: family.instructor.token,
    }
    const version = (await readNotice(request, family.guardian.token, id)).body?.updatedAt
    for (const [who, token] of Object.entries(strangers)) {
      const answers = [
        await readNotice(request, token, id),
        await listNotices(request, token, `personId=${kuba}`),
        await previewNotice(request, token, {
          personId: kuba,
          kind: 'range',
          startsOn: addDays(today, 1),
          endsOn: addDays(today, 3),
        }),
        await createNotice(request, token, {
          personId: kuba,
          kind: 'range',
          startsOn: addDays(today, 1),
          endsOn: addDays(today, 3),
          category: 'illness',
        }),
        await updateNotice(request, token, id, {
          kind: 'range',
          startsOn: addDays(today, 1),
          endsOn: addDays(today, 3),
          category: 'other',
          updatedAt: version,
        }),
        await withdrawNotice(request, token, id, { updatedAt: version }),
      ]
      for (const answer of answers) {
        expect(answer.status, `${who}: ${JSON.stringify(answer.body)}`).toBe(403)
        const text = JSON.stringify(answer.body)
        expect(text).not.toContain('injury')
        expect(text).not.toContain(note)
      }
      // A stranger's own list does not name Kuba's notice either.
      const own = await listNotices(request, token)
      expect(own.status).toBe(200)
      expect(own.body?.items?.some((item) => item.id === id)).toBe(false)
    }

    // Kuba, the guardian and the coach of Żaki read it with the note; only the coach's read is logged.
    for (const token of [family.elder.token, family.guardian.token]) {
      const read = await readNotice(request, token, id)
      expect(read.status, JSON.stringify(read.body)).toBe(200)
      expect(read.body).toMatchObject({ category: 'injury', note, hasNote: true })
    }
    expect(await noteReads(club.tenant.tenantId, id)).toEqual([])
    const coachRead = await readNotice(request, family.coach.token, id, session.id)
    expect(coachRead.status, JSON.stringify(coachRead.body)).toBe(200)
    expect(coachRead.body?.note).toBe(note)
    const fromSession = { acting_role: 'coach', purpose: 'absence_note', occurrence_id: session.id, group_id: null }
    expect(await noteReads(club.tenant.tenantId, id)).toEqual([fromSession])
    // A read from outside a session (the notice has none) is logged against Żaki, never against the notice id.
    const groupRead = await readNotice(request, family.coach.token, id)
    expect(groupRead.status, JSON.stringify(groupRead.body)).toBe(200)
    expect(groupRead.body?.note).toBe(note)
    expect(await noteReads(club.tenant.tenantId, id)).toEqual([
      fromSession,
      { acting_role: 'coach', purpose: 'absence_note', occurrence_id: null, group_id: family.zaki },
    ])

    // The coach's list names the notice on Kuba's row, never the note; the other group's coach gets no list.
    const list = await readAttendanceList(request, family.coach.token, session.id)
    expect(list.status).toBe(200)
    const row = list.body?.rows?.find((entry) => entry.personId === kuba) as Record<string, unknown> | undefined
    expect(row).toMatchObject({ excused: true, absenceNotice: { id, category: 'injury', hasNote: true } })
    expect(JSON.stringify(list.body)).not.toContain(note)
    expect((await readAttendanceList(request, family.instructor.token, session.id)).status).toBe(403)
  } finally {
    await club.cleanup()
  }
})
