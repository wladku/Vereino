import { expect, test } from '@playwright/test'
import { calendarDate, createClub } from '../_fixtures/club'
import { addMembership, signedInStaff } from '../_fixtures/groups'
import {
  documentsClubFor,
  draftDocument,
  paperRows,
  published,
  recordPaper,
  statesOf,
} from '../_fixtures/club-documents'

// TEST-PD07 (participation declarations spec REQ-PD09, DD-PD09, AC-PD08; #1698): the coordinator of the section records
// signed papers — for Jan with his guardian named on the paper, for Leo naming nobody known — with the date on the paper;
// the rows are channel `paper`, name the guardian (or nobody) and the coordinator who recorded them, keep the note
// encrypted, and count as confirmed. A repeat is idempotent. A future date, a date before the version, a person the
// paper may not name, a child of another section (skipped), a coach and a guardian are refused.
test.describe.configure({ timeout: 480_000 })

test('TEST-PD07 staff record paper confirmations', async ({ request }) => {
  const club = await createClub(request, 'test-pd07-paper')
  try {
    const docs = await documentsClubFor(request, club)
    const coordinator = await signedInStaff(request, club, {
      firstName: 'Celina',
      lastName: 'Koordynator',
      role: 'coordinator',
      sectionId: docs.section,
    })
    const coach = await signedInStaff(request, club, { firstName: 'Kamil', lastName: 'Prowadzący', role: 'coach' })
    await addMembership(request, docs.admin, {
      groupId: docs.groupA,
      personId: coach.personId,
      role: 'coach',
      validFrom: calendarDate(-30),
    })
    const id = await draftDocument(request, docs.admin, { scopeKind: 'section', sectionId: docs.section })
    const { versionId } = await published(request, docs.admin, id)
    const today = calendarDate()
    const note = 'Papier w segregatorze sekcji'

    const named = await recordPaper(request, coordinator.token, id, {
      versionId,
      subjectPersonIds: [docs.c1],
      confirmedOn: today,
      byPersonId: docs.g1.personId,
      note,
    })
    expect(named.status, JSON.stringify(named.body)).toBe(201)
    expect(named.body?.items?.[0]).toMatchObject({ subjectPersonId: docs.c1, created: true })
    const nobodyNamed = await recordPaper(request, coordinator.token, id, {
      versionId,
      subjectPersonIds: [docs.c3, docs.d1],
      confirmedOn: today,
    })
    expect(nobodyNamed.status, JSON.stringify(nobodyNamed.body)).toBe(201)
    expect(nobodyNamed.body?.items?.map((item) => item.subjectPersonId)).toEqual([docs.c3])
    // The child of the other section is not the coordinator's and not in the document's scope.
    expect(nobodyNamed.body?.skipped).toEqual([{ subjectPersonId: docs.d1, reason: 'not_in_scope' }])

    const again = await recordPaper(request, coordinator.token, id, {
      versionId,
      subjectPersonIds: [docs.c1],
      confirmedOn: today,
      byPersonId: docs.g1.personId,
    })
    expect(again.status, JSON.stringify(again.body)).toBe(201)
    expect(again.body?.items?.[0]).toMatchObject({ created: false })

    const rows = await paperRows(id)
    expect(rows).toHaveLength(2)
    const jan = rows.find((row) => row.subject_person_id === docs.c1)
    expect(jan).toMatchObject({
      by_person_id: docs.g1.personId,
      by_role: 'guardian',
      recorded_by_person_id: coordinator.personId,
    })
    expect(jan?.confirmed_at.toISOString().slice(0, 10)).toBe(today)
    expect(jan?.note).toBeTruthy()
    expect(jan?.note).not.toContain('segregatorze')
    expect(rows.find((row) => row.subject_person_id === docs.c3)).toMatchObject({
      by_person_id: null,
      by_role: null,
      recorded_by_person_id: coordinator.personId,
    })

    const states = await statesOf(request, docs.admin, id)
    expect(states.get(docs.c1)).toMatchObject({ state: 'confirmed', channel: 'paper' })
    expect(states.get(docs.c3)).toMatchObject({ state: 'confirmed', channel: 'paper' })
    expect(states.get(docs.c2)?.state).toBe('missing')

    // Refusals.
    const future = await recordPaper(request, coordinator.token, id, {
      versionId,
      subjectPersonIds: [docs.c2],
      confirmedOn: calendarDate(1),
    })
    expect(future.status, JSON.stringify(future.body)).toBe(422)
    expect(future.body).toMatchObject({ code: 'club_documents_invalid', field: 'confirmedOn' })
    const beforeVersion = await recordPaper(request, coordinator.token, id, {
      versionId,
      subjectPersonIds: [docs.c2],
      confirmedOn: calendarDate(-1),
    })
    expect(beforeVersion.status, JSON.stringify(beforeVersion.body)).toBe(422)
    const wrongPerson = await recordPaper(request, coordinator.token, id, {
      versionId,
      subjectPersonIds: [docs.c2],
      confirmedOn: today,
      byPersonId: docs.g2.personId,
    })
    expect(wrongPerson.status, JSON.stringify(wrongPerson.body)).toBe(422)
    expect(wrongPerson.body).toMatchObject({ field: 'byPersonId' })
    const asCoach = await recordPaper(request, coach.token, id, {
      versionId,
      subjectPersonIds: [docs.c2],
      confirmedOn: today,
    })
    expect(asCoach.status, JSON.stringify(asCoach.body)).toBe(403)
    const asGuardian = await recordPaper(request, docs.g1.token, id, {
      versionId,
      subjectPersonIds: [docs.c2],
      confirmedOn: today,
    })
    expect(asGuardian.status, JSON.stringify(asGuardian.body)).toBe(403)
    expect((await statesOf(request, docs.admin, id)).get(docs.c2)?.state).toBe('missing')
  } finally {
    await club.cleanup()
  }
})
