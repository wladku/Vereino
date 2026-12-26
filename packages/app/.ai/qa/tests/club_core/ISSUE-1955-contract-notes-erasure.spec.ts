import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import {
  OPTIMISTIC_LOCK_HEADER,
  birthDateTurning,
  calendarDate,
  call,
  createClub,
  createPerson,
  getPerson,
} from '../_fixtures/club'
import { actionLogEntries } from '../_fixtures/people'

// ISSUE-1955 (security report since 2026-12-06, unit PR #1889): anonymising a person clears the free-text notes of
// their contracts. Fictional club KS Victoria: a coach with a running contract and one that would start later (the
// departure ends the first and removes the second), both with notes, and a control coach with notes. After
// `people.persons.anonymize` both contracts of the coach hold no notes, while their kind, period and rates stay
// (retention schedule R14); the control coach's notes are untouched; the erasure's audit entry names
// `club_core_contracts` with its row count and the kept `staff_contracts` category, never a note.
test.describe.configure({ timeout: 300_000 })

type ContractRow = {
  notes: string | null
  terms: string | null
  kind: string
  valid_from: string
  deleted_at: Date | null
}

async function contractRow(id: string): Promise<ContractRow | null> {
  return withClient(async (client) => {
    const result = await client.query<ContractRow>(
      'select notes, terms, kind, valid_from::text as valid_from, deleted_at from club_core_contracts where id = $1',
      [id],
    )
    return result.rows[0] ?? null
  })
}

async function coachContract(
  request: APIRequestContext,
  token: string,
  personId: string,
  validFrom: string,
  notes: string,
  validTo: string | null = null,
): Promise<string> {
  const created = await call<{ id?: string }>(request, 'POST', '/api/club_core/contracts', token, {
    data: {
      partyType: 'person',
      partyId: personId,
      kind: 'coach',
      validFrom,
      validTo,
      terms: { baseMonthly: 150000, unitRate: 8000, matchRate: 10000, travelRate: 5000 },
      notes,
    },
  })
  expect(created.status, JSON.stringify(created.body)).toBe(201)
  return String(created.body?.id)
}

test('ISSUE-1955-contract-notes-erasure anonymising a person clears the notes of their contracts', async ({
  request,
}) => {
  const club = await createClub(request, 'issue-1955-contract-notes-erasure')
  try {
    const admin = club.adminToken
    const lastName = 'Trenerska'
    const coach = await createPerson(request, admin, {
      firstName: 'Anna',
      lastName,
      birthDate: birthDateTurning(40),
    })
    const control = await createPerson(request, admin, {
      firstName: 'Marek',
      lastName: 'Kontrolny',
      birthDate: birthDateTurning(45),
    })
    const runningNote = 'Anna Trenerska prosi o wypłatę gotówką, kontuzja kolana'
    const laterNote = 'Anna Trenerska wraca po urlopie macierzyńskim'
    const controlNote = 'Marek Kontrolny prowadzi też obóz letni'
    const running = await coachContract(request, admin, coach, calendarDate(-30), runningNote, calendarDate(10))
    const later = await coachContract(request, admin, coach, calendarDate(30), laterNote)
    const controlContract = await coachContract(request, admin, control, calendarDate(-30), controlNote)
    const runningBefore = await contractRow(running)
    expect(runningBefore?.notes).not.toBeNull()

    // The coach leaves today: the running contract ends, the later one is removed.
    const lastDay = calendarDate()
    const preview = await call<{ previewToken?: string }>(request, 'POST', '/api/people/departures/preview', admin, {
      data: { personIds: [coach], lastDay },
    })
    expect(preview.status, JSON.stringify(preview.body)).toBe(200)
    const departed = await call(request, 'POST', '/api/people/departures', admin, {
      data: { personIds: [coach], lastDay, previewToken: preview.body?.previewToken },
    })
    expect(departed.status, JSON.stringify(departed.body)).toBe(200)
    expect((await contractRow(later))?.deleted_at).not.toBeNull()
    expect((await contractRow(later))?.notes).not.toBeNull()

    // The recorded erasure request, then the anonymisation.
    const erasure = await call<{ id?: string }>(request, 'POST', '/api/people/departure-requests', admin, {
      data: { subjectPersonId: coach, requesterKind: 'self', erasure: true, note: 'Letter' },
    })
    expect(erasure.status, JSON.stringify(erasure.body)).toBe(201)
    const version = await getPerson(request, admin, coach)
    const anonymized = await call(request, 'POST', `/api/people/persons/${coach}/anonymize`, admin, {
      data: { requestId: erasure.body?.id, confirmLastName: lastName },
      headers: { [OPTIMISTIC_LOCK_HEADER]: String((version.body as { updatedAt?: string }).updatedAt) },
    })
    expect(anonymized.status, JSON.stringify(anonymized.body)).toBe(200)

    // Both contracts of the coach hold no notes; kind, period and rates stay (R14).
    expect(await contractRow(running)).toMatchObject({
      notes: null,
      kind: 'coach',
      valid_from: runningBefore?.valid_from,
    })
    expect((await contractRow(later))?.notes).toBeNull()
    const runningList = await call<{ items?: { id: string; notes: string | null; terms: unknown }[] }>(
      request,
      'GET',
      `/api/club_core/contracts?ids=${running}`,
      admin,
    )
    expect(runningList.status, JSON.stringify(runningList.body)).toBe(200)
    expect(runningList.body?.items?.find((item) => item.id === running)).toMatchObject({
      notes: null,
      terms: { baseMonthly: 150000, unitRate: 8000, matchRate: 10000, travelRate: 5000 },
    })
    // The control coach's contract keeps its notes.
    const controlList = await call<{ items?: { id: string; notes: string | null }[] }>(
      request,
      'GET',
      `/api/club_core/contracts?ids=${controlContract}`,
      admin,
    )
    expect(controlList.status, JSON.stringify(controlList.body)).toBe(200)
    expect(controlList.body?.items?.find((item) => item.id === controlContract)?.notes).toBe(controlNote)

    // The audit entry (S9.6): the table with its row count and the kept category, never a note.
    const erasureLog = (await actionLogEntries(request, admin, coach)).find(
      (entry) => entry.commandId === 'people.persons.anonymize',
    )
    expect(erasureLog?.context?.tablesTouched).toEqual(
      expect.arrayContaining([{ table: 'club_core_contracts', rows: 2 }]),
    )
    const keptData = (erasureLog?.context?.keptData ?? []) as { category: string; retention: string }[]
    expect(keptData.find((entry) => entry.category === 'staff_contracts')?.retention).toBe('R14')
    const logText = JSON.stringify(erasureLog?.context ?? {})
    for (const note of [runningNote, laterNote, 'Trenerska prosi', 'macierzyńskim']) {
      expect(logText).not.toContain(note)
    }
  } finally {
    await club.cleanup()
  }
})
