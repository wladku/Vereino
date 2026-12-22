import { expect, test, type APIRequestContext, type Page, type TestInfo } from '@playwright/test'
import { setRoleAclFeatures } from '@open-mercato/core/helpers/integration/authFixtures'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { redoByLogId, undoByToken } from '@open-mercato/core/helpers/integration/undoHarness'
import { decryptedActionLogs, type DecryptedActionLog } from '../_fixtures/action-log-rows'
import { signInBrowserContext } from '../_fixtures/auth'
import { OPTIMISTIC_LOCK_HEADER, calendarDate, call, createClub } from '../_fixtures/club'
import { create } from '../_fixtures/club-structure'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-1879 (P19 Q9 of the gap analysis round 2, owner decision on #1859): a contract carries optional free-text
// notes, like an institution. Fictional club KS Victoria:
// - a management agreement is created with notes and an edit changes them, both through the API; the list returns
//   them and the column holds ciphertext, never the plain text;
// - the audit log keeps no note in the stored redo input (create `{}`, update `{ id }`), and undo and redo of the
//   edit still put the notes back (the redo is rebuilt from the entry's snapshot);
// - the edit page shows the notes and saves a change typed into them;
// - another club neither reads nor changes the contract (an unknown id: empty list, 404).
test.describe.configure({ timeout: 300_000 })

type ContractItem = { id: string; notes: string | null; updatedAt: string | null }

async function readContract(request: APIRequestContext, token: string, id: string): Promise<ContractItem | null> {
  const list = await call<{ items?: ContractItem[] }>(request, 'GET', `/api/club_core/contracts?ids=${id}`, token)
  expect(list.status, JSON.stringify(list.body)).toBe(200)
  return list.body?.items?.find((item) => item.id === id) ?? null
}

async function putNotes(request: APIRequestContext, token: string, id: string, notes: string | null, version: string) {
  return call(request, 'PUT', '/api/club_core/contracts', token, {
    data: { id, validFrom: calendarDate(), validTo: null, notes },
    headers: { [OPTIMISTIC_LOCK_HEADER]: version },
  })
}

async function storedNotes(id: string): Promise<string | null> {
  return withClient(async (client) => {
    const result = await client.query<{ notes: string | null }>('select notes from club_core_contracts where id = $1', [
      id,
    ])
    return result.rows[0]?.notes ?? null
  })
}

function rowOf(rows: DecryptedActionLog[], commandId: string): DecryptedActionLog {
  const found = rows.filter((row) => row.commandId === commandId)
  expect(
    found.map((row) => row.commandId),
    `rows of ${commandId}`,
  ).toEqual([commandId])
  return found[0]
}

async function shot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  await page.waitForLoadState('networkidle')
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true })
}

test('ISSUE-1879-contract-notes a contract keeps free-text notes, edited on its page and kept from other clubs', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'issue-1879-contract-notes')
  const other = await createClub(request, 'issue-1879-contract-notes-other')
  try {
    const admin = club.adminToken
    const firstNote = 'Klucze u gospodarza obiektu KS Victoria'
    const secondNote = 'Faktura do 10. dnia miesiąca'
    const typedNote = 'Aneks podpisany w grudniu'

    // Create with notes: the list returns them, the column holds ciphertext.
    const gmina = await create(request, admin, 'institutions', { name: 'Gmina Victoria', type: 'municipality' })
    const created = await call<{ id?: string }>(request, 'POST', '/api/club_core/contracts', admin, {
      data: {
        partyType: 'institution',
        partyId: gmina,
        kind: 'facility_management',
        validFrom: calendarDate(),
        validTo: null,
        terms: { paymentDeadlineDays: 5 },
        notes: `  ${firstNote}  `,
      },
    })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const contractId = String(created.body?.id)
    const afterCreate = await readContract(request, admin, contractId)
    expect(afterCreate?.notes).toBe(firstNote)
    const cipher = await storedNotes(contractId)
    expect(cipher).not.toBeNull()
    expect(cipher).not.toContain('Victoria')

    // Edit the notes through the API.
    const edited = await putNotes(request, admin, contractId, secondNote, String(afterCreate?.updatedAt))
    expect(edited.status, JSON.stringify(edited.body)).toBe(200)
    expect((await readContract(request, admin, contractId))?.notes).toBe(secondNote)

    // Another club: the contract is an unknown id.
    const foreign = await call<{ items?: ContractItem[] }>(
      request,
      'GET',
      `/api/club_core/contracts?ids=${contractId}`,
      other.adminToken,
    )
    expect(foreign.status, JSON.stringify(foreign.body)).toBe(200)
    expect(foreign.body?.items ?? []).toEqual([])
    const foreignEdit = await putNotes(request, other.adminToken, contractId, 'Obcy klub', new Date().toISOString())
    expect(foreignEdit.status, JSON.stringify(foreignEdit.body)).toBe(404)
    expect((await readContract(request, admin, contractId))?.notes).toBe(secondNote)

    // The audit log: no note in a stored redo input; undo and redo of the edit put the notes back.
    const rows = await decryptedActionLogs(club.tenant.tenantId, contractId)
    expect(rowOf(rows, 'club_core.contracts.create').commandPayload).toEqual({ __redoInput: {}, value: null })
    const update = rowOf(rows, 'club_core.contracts.update')
    expect(update.commandPayload).toEqual({ __redoInput: { id: contractId }, value: null })
    for (const row of rows) {
      const stored = JSON.stringify({ redo: row.commandPayload, context: row.context })
      expect(stored, `${String(row.commandId)} keeps a note`).not.toContain('Victoria')
      expect(stored, `${String(row.commandId)} keeps a note`).not.toContain('Faktura')
    }
    const undone = await undoByToken(request, admin, String(update.undoToken))
    expect(undone.status(), await undone.text()).toBe(200)
    expect((await readContract(request, admin, contractId))?.notes).toBe(firstNote)
    // No Vereino role grants redo today (as TEST-F01), so the administrator's platform role gets the feature.
    await setRoleAclFeatures(request, club.superToken, {
      roleId: club.tenant.roleId,
      features: ['audit_logs.view_self', 'audit_logs.undo_self', 'audit_logs.redo_self'],
    })
    const redone = await redoByLogId(request, admin, update.id)
    expect(redone.status(), await redone.text()).toBe(200)
    expect((await readContract(request, admin, contractId))?.notes).toBe(secondNote)

    // The edit page shows the notes and saves a typed change.
    await signInBrowserContext(page.request, club.tenant.email, club.tenant.password)
    const consoleErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })
    await page.goto(`/backend/club/contracts/${contractId}/edit`)
    const notes = page.locator('[data-crud-field-id="notes"] textarea')
    await expect(notes).toHaveValue(secondNote)
    await expect(
      page
        .locator('[data-crud-field-id="notes"]')
        .getByText(uiText('club_core.contracts.fields.notes', { exact: true })),
    ).toBeVisible()
    await shot(page, testInfo, 'issue-1879-contract-notes-edit')
    await notes.fill(typedNote)
    await page
      .getByRole('button', { name: uiText('club_core.common.save', { exact: true }) })
      .first()
      .click()
    await expect.poll(async () => (await readContract(request, admin, contractId))?.notes).toBe(typedNote)
    expect(consoleErrors).toEqual([])
  } finally {
    await other.cleanup()
    await club.cleanup()
  }
})
