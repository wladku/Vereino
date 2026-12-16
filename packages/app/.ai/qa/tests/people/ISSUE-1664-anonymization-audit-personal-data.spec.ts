import { expect, test, type APIRequestContext } from '@playwright/test'
import { setRoleAclFeatures } from '@open-mercato/core/helpers/integration/authFixtures'
import { redoByLogId, undoByToken } from '@open-mercato/core/helpers/integration/undoHarness'
import { decryptedActionLogs, type DecryptedActionLog } from '../_fixtures/action-log-rows'
import {
  OPTIMISTIC_LOCK_HEADER,
  calendarDate,
  call,
  createClub,
  createPerson,
  getPerson,
  uniqueSuffix,
} from '../_fixtures/club'

// ISSUE-1664 (#1664; people life-cycle spec REQ-L05, S9.6): the audit log keeps no personal data of a person in the
// stored redo input. The command bus keeps a command's raw input in `action_logs.command_payload.__redoInput`; the
// anonymisation clears the person's row, not those audit rows. Here a person is created with every personal field,
// edited (the edit undone and redone: the redo is rebuilt from the entry's snapshot), left the club, had an erasure
// request recorded with a note naming them, and was anonymised. The rows are read straight from the database and
// decrypted with the tenant's key (`_fixtures/action-log-rows.ts`; no audit route returns the redo input):
// - `people.persons.create` stores `{}` and `people.persons.update` stores `{ id }` as the redo input;
// - `people.persons.anonymize` and `people.departure_requests.record` store none (`command_payload` null);
// - no row of the club holds a personal value in its redo input or its context.
// Not checked: the before/after snapshots of the create and the edit, which still hold the old values — the residual
// risk V-L03 of the people life-cycle spec; scrubbing them is the owner's decision on #1664.
test.describe.configure({ timeout: 300_000 })

const PESEL = '90010100009'

async function versionOf(request: APIRequestContext, token: string, personId: string): Promise<string> {
  const read = await getPerson(request, token, personId)
  expect(read.status, JSON.stringify(read.body)).toBe(200)
  return String((read.body as { updatedAt?: string }).updatedAt)
}

async function lastNameOf(request: APIRequestContext, token: string, personId: string): Promise<string> {
  const read = await getPerson(request, token, personId)
  expect(read.status, JSON.stringify(read.body)).toBe(200)
  return String((read.body as { lastName?: string }).lastName)
}

function rowOf(rows: DecryptedActionLog[], commandId: string): DecryptedActionLog {
  const found = rows.filter((row) => row.commandId === commandId)
  expect(
    found.map((row) => row.commandId),
    `rows of ${commandId}`,
  ).toEqual([commandId])
  return found[0]
}

test('ISSUE-1664-anonymization-audit-personal-data the audit log keeps no personal data in the redo input', async ({
  request,
}) => {
  const club = await createClub(request, 'issue-1664-audit-personal-data')
  try {
    const admin = club.adminToken
    const suffix = uniqueSuffix()
    const firstName = `Zofiaaudyt${suffix}`
    const lastName = `Audytowska${suffix}`
    const newLastName = `Poprawiona${suffix}`
    const email = `zofia.${suffix}@example.org`
    const newEmail = `zofia.new.${suffix}@example.org`
    const phone = '+48601664001'
    const newPhone = '+48601664002'
    const notes = `Uwagi ${suffix}`
    const birthDate = '1987-06-15'
    const personal = [firstName, lastName, newLastName, email, newEmail, phone, newPhone, notes, PESEL, birthDate]

    const personId = await createPerson(request, admin, {
      firstName,
      lastName,
      birthDate,
      email,
      phone,
      notes,
      pesel: PESEL,
    })
    const updated = await call(request, 'PUT', '/api/people/persons', admin, {
      data: { id: personId, lastName: newLastName, email: newEmail, phone: newPhone },
      headers: { [OPTIMISTIC_LOCK_HEADER]: await versionOf(request, admin, personId) },
    })
    expect(updated.status, JSON.stringify(updated.body)).toBe(200)

    // The stored redo inputs (the bus's whole envelope): nothing for the create, the person id for the edit.
    const beforeErasure = await decryptedActionLogs(club.tenant.tenantId, personId)
    expect(rowOf(beforeErasure, 'people.persons.create').commandPayload).toEqual({ __redoInput: {}, value: null })
    const update = rowOf(beforeErasure, 'people.persons.update')
    expect(update.commandPayload).toEqual({ __redoInput: { id: personId }, value: null })

    // Undo and redo still work: the redo puts the edited values back from the entry's `snapshotAfter`.
    const undone = await undoByToken(request, admin, String(update.undoToken))
    expect(undone.status(), await undone.text()).toBe(200)
    expect(await lastNameOf(request, admin, personId)).toBe(lastName)
    // No Vereino role grants redo today (as TEST-F01), so the administrator's platform role gets the feature.
    await setRoleAclFeatures(request, club.superToken, {
      roleId: club.tenant.roleId,
      features: ['audit_logs.view_self', 'audit_logs.undo_self', 'audit_logs.redo_self'],
    })
    const redone = await redoByLogId(request, admin, update.id)
    expect(redone.status(), await redone.text()).toBe(200)
    expect(await lastNameOf(request, admin, personId)).toBe(newLastName)
    const read = await getPerson(request, admin, personId)
    expect(read.body).toMatchObject({ email: newEmail, phone: newPhone })

    // The person leaves today, an erasure request naming them is recorded, and the administrator anonymises them.
    const lastDay = calendarDate()
    const preview = await call<{ previewToken?: string }>(request, 'POST', '/api/people/departures/preview', admin, {
      data: { personIds: [personId], lastDay },
    })
    expect(preview.status, JSON.stringify(preview.body)).toBe(200)
    const departed = await call(request, 'POST', '/api/people/departures', admin, {
      data: { personIds: [personId], lastDay, previewToken: preview.body?.previewToken },
    })
    expect(departed.status, JSON.stringify(departed.body)).toBe(200)
    const recorded = await call<{ id?: string }>(request, 'POST', '/api/people/departure-requests', admin, {
      data: { subjectPersonId: personId, requesterKind: 'self', erasure: true, note: `Letter from ${lastName}` },
    })
    expect(recorded.status, JSON.stringify(recorded.body)).toBe(201)
    const anonymized = await call(request, 'POST', `/api/people/persons/${personId}/anonymize`, admin, {
      data: { requestId: recorded.body?.id, confirmLastName: newLastName },
      headers: { [OPTIMISTIC_LOCK_HEADER]: await versionOf(request, admin, personId) },
    })
    expect(anonymized.status, JSON.stringify(anonymized.body)).toBe(200)

    const rows = await decryptedActionLogs(club.tenant.tenantId)
    const anonymize = rowOf(rows, 'people.persons.anonymize')
    expect(anonymize).toMatchObject({ resourceId: personId, commandPayload: null, undoToken: null })
    expect(rowOf(rows, 'people.departure_requests.record').commandPayload).toBeNull()
    for (const row of rows) {
      const stored = JSON.stringify({ redo: row.commandPayload, context: row.context })
      for (const value of personal) {
        expect(stored, `${String(row.commandId)} (${row.id}) keeps ${value}`).not.toContain(value)
      }
    }
  } finally {
    await club.cleanup()
  }
})
