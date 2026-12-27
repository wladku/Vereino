import { expect, test, type APIRequestContext } from '@playwright/test'
import { setRoleAclFeatures } from '@open-mercato/core/helpers/integration/authFixtures'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { redoByLogId, undoByToken } from '@open-mercato/core/helpers/integration/undoHarness'
import { decryptedActionLogs, type DecryptedActionLog } from '../_fixtures/action-log-rows'
import { updateClubSettings } from '../_fixtures/members'
import {
  OPTIMISTIC_LOCK_HEADER,
  calendarDate,
  call,
  createClub,
  createPerson,
  getPerson,
  mercato,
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
// - the anonymisation strips the person's earlier rows through the platform `stripForResources` (item 4, owner decision
//   2026-12-16, option A; V-L03): their redo input, snapshots, context and undo token are null, the rows themselves
//   stay, and the anonymisation's own entry counts them;
// - no row of the club holds a personal value in its redo input, its snapshots or its context.
// Then one earlier row is given back a snapshot with the person's names, as a row an anonymisation before #1664 left
// (written as plain JSON, so finding it is a real text match, not a search over ciphertext). The one-off
// `people audit-strip --anonymized --apply` skips the person while their anonymisation entry records the strip (it
// would null that entry's context too). With the entry as an anonymisation before #1664 wrote it, a dry run counts the
// rows and changes nothing, `--apply` strips them (the entry's context included), and a second `--apply` is harmless.
test.describe.configure({ timeout: 300_000 })

type StripReport = {
  mode: string
  clubs: number
  people: number
  skipped: number
  rows: number
  stripped: number
  pending: number
}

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

test('ISSUE-1664-anonymization-audit-personal-data the audit log keeps no personal data of an anonymised person', async ({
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
    // The one-off walks the clubs of the club list (`club_core_club_settings` rows); a club's first save creates its row.
    const saved = await updateClubSettings(request, admin, { defaultLocale: 'pl' })
    expect(saved.status, JSON.stringify(saved.body)).toBe(200)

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
    // The person's earlier rows: kept, with nothing but ids, actor and time left.
    const earlier = rows.filter((row) => row.resourceId === personId && row.id !== anonymize.id)
    expect(earlier.map((row) => row.commandId)).toEqual(
      expect.arrayContaining(['people.persons.create', 'people.persons.update', 'people.persons.depart']),
    )
    for (const row of earlier) {
      expect(row, `${String(row.commandId)} (${row.id})`).toMatchObject({
        commandPayload: null,
        snapshotBefore: null,
        snapshotAfter: null,
        context: null,
        undoToken: null,
      })
    }
    const anonymizeContext = anonymize.context as { auditRowsStripped?: number; auditRowsPending?: number }
    expect(anonymizeContext.auditRowsStripped).toBeGreaterThanOrEqual(earlier.length)
    expect(anonymizeContext.auditRowsPending).toBe(0)
    expect(anonymizeContext).not.toHaveProperty('auditStripFailed')
    const expectNoPersonalData = (all: DecryptedActionLog[]) => {
      for (const row of all) {
        const stored = JSON.stringify({
          redo: row.commandPayload,
          before: row.snapshotBefore,
          after: row.snapshotAfter,
          context: row.context,
        })
        for (const value of personal) {
          expect(stored, `${String(row.commandId)} (${row.id}) keeps ${value}`).not.toContain(value)
        }
      }
    }
    expectNoPersonalData(rows)

    // A row an anonymisation before #1664 left: the create's snapshot with the names, back in place.
    const createRow = rowOf(rows, 'people.persons.create')
    const legacy = JSON.stringify({ id: personId, firstName, lastName })
    await withClient((client) =>
      client.query(`update action_logs set snapshot_after = $2::jsonb where id = $1`, [createRow.id, legacy]),
    )
    const legacyText = async () =>
      withClient(async (client) => {
        const { rows: found } = await client.query<{ row_text: string }>(
          `select a::text as row_text from action_logs a where a.id = $1`,
          [createRow.id],
        )
        return found[0]?.row_text ?? ''
      })
    expect(await legacyText()).toContain(lastName)

    // This person's anonymisation stripped the rows itself, so the one-off skips them and keeps that entry's context.
    const skipping = mercato(['people', 'audit-strip', '--anonymized', '--apply']) as StripReport
    expect(Object.keys(skipping).sort()).toEqual(['clubs', 'mode', 'pending', 'people', 'rows', 'skipped', 'stripped'])
    expect(skipping.mode).toBe('apply')
    expect(skipping.skipped, JSON.stringify(skipping)).toBeGreaterThanOrEqual(1)
    expect(await legacyText()).toContain(lastName)

    // As an anonymisation before #1664 left it: an entry without the strip's counts (plain JSON, ids only).
    await withClient((client) =>
      client.query(`update action_logs set context_json = $2::jsonb where id = $1`, [
        anonymize.id,
        JSON.stringify({ reason: 'erasure_request', requestId: recorded.body?.id }),
      ]),
    )
    const dryRun = mercato(['people', 'audit-strip', '--anonymized']) as StripReport
    expect(dryRun).toMatchObject({ mode: 'dry-run', stripped: 0, pending: 0 })
    expect(dryRun.people, JSON.stringify(dryRun)).toBeGreaterThanOrEqual(1)
    expect(dryRun.rows).toBeGreaterThanOrEqual(2)
    expect(await legacyText()).toContain(lastName)

    const applied = mercato(['people', 'audit-strip', '--anonymized', '--apply']) as StripReport
    expect(applied.mode).toBe('apply')
    expect(applied.stripped, JSON.stringify(applied)).toBeGreaterThanOrEqual(2)
    expect(await legacyText()).not.toContain(lastName)
    const after = await decryptedActionLogs(club.tenant.tenantId, personId)
    // The anonymisation entry stays, without its context: the documented effect of the one-off on older erasures.
    expect(rowOf(after, 'people.persons.anonymize')).toMatchObject({ context: null, commandPayload: null })
    const again = mercato(['people', 'audit-strip', '--anonymized', '--apply']) as StripReport
    expect(again.mode).toBe('apply')
    expectNoPersonalData(await decryptedActionLogs(club.tenant.tenantId))
  } finally {
    await club.cleanup()
  }
})
