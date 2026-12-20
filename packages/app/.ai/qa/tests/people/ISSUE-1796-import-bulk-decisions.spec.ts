import { expect, test, type APIRequestContext } from '@playwright/test'
import { undoByToken } from '@open-mercato/core/helpers/integration/undoHarness'
import { getAuthToken } from '../_fixtures/auth'
import { scanBlockingViolations, prepareForAccessibilityScan, expectNoPageOverflow } from '../_fixtures/axe'
import {
  OPTIMISTIC_LOCK_HEADER,
  birthDateTurning,
  call,
  createClub,
  createPerson,
  createSecondOrganization,
  createStaff,
  signInAs,
} from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import {
  PESEL_NEW_CHILD,
  csvFile,
  decideRow,
  familiesCsv,
  getImport,
  importAction,
  importRows,
  previewImport,
  rawImportRows,
  type ImportRowView,
  type ImportView,
  type SheetCell,
} from '../_fixtures/imports'
import { setUserFeatures } from '../_fixtures/members'
import { actionLogEntries } from '../_fixtures/people'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-1796: a sheet without a PESEL or identifier column puts every row in the review queue; "Create all" and
// "Skip all" (`POST /api/people/imports/{id}/decisions`, `people.imports.decide_all`) decide every waiting row in one
// transaction under the import's lock token. A mixed batch — twelve new children without identifiers, one child with
// the same names and birth date as a club member (a possible match, left for a manual decision), one error row and one
// identified new row — is committed after one bulk action and one manual decision; the error row is skipped. The bulk
// decision is undoable, refused without or with a stale lock token, refused to a user without the administrator grant
// (403) and unknown to another organization or tenant (404). The record page offers both actions with the counts,
// confirms, lists the rows left and the error rows, at 375 px with no blocking axe violation.
test.describe.configure({ timeout: 300_000 })

const NEW_ROWS = 12
/** Sheet row numbers: the header is row 1, so the twelve new children are rows 2–13. */
const POSSIBLE_MATCH_ROW = NEW_ROWS + 2
const ERROR_ROW = NEW_ROWS + 3
const IDENTIFIED_ROW = NEW_ROWS + 4

function bulkRows(): SheetCell[][] {
  const children: SheetCell[][] = Array.from({ length: NEW_ROWS }, (_, index) => [
    `Dziecko${String(index + 1)}`,
    'Hurtowa',
    `2016-02-${String(index + 1).padStart(2, '0')}`,
    null,
    `Rodzic${String(index + 1)}`,
    'Hurtowa',
    null,
    null,
    null,
  ])
  return [
    ...children,
    // The club already holds Zofia Kowalska born 2015-06-12 (without a PESEL): a possible match.
    ['Zofia', 'Kowalska', '2015-06-12', null, 'Maria', 'Kowalska', null, null, null],
    ['Piotr', 'Zły', '31.02.2015', null, 'Adam', 'Zły', null, null, null],
    ['Ola', 'Nowa', '2016-05-01', PESEL_NEW_CHILD, 'Anna', 'Nowa', null, null, null],
  ]
}

type BulkAnswer = {
  ok?: boolean
  action?: string
  decided?: number
  possibleMatchRowNos?: number[]
  errorRowCount?: number
  updatedAt?: string
  code?: string
}

function decideAll(
  request: APIRequestContext,
  token: string,
  importId: string,
  action: 'create' | 'skip',
  lockToken: string | null,
) {
  return call<BulkAnswer>(request, 'POST', `/api/people/imports/${importId}/decisions`, token, {
    data: { action },
    headers: lockToken ? { [OPTIMISTIC_LOCK_HEADER]: lockToken } : {},
  })
}

async function currentImport(request: APIRequestContext, token: string, id: string): Promise<ImportView> {
  const result = await getImport(request, token, id)
  expect(result.status, JSON.stringify(result.body)).toBe(200)
  return result.body as ImportView
}

function rowNo(rows: readonly ImportRowView[], no: number): ImportRowView & { possibleMatch?: boolean } {
  const found = rows.find((row) => row.rowNo === no)
  if (!found) throw new Error(`[internal] row ${String(no)} missing`)
  return found
}

test('ISSUE-1796 bulk decisions: create all leaves the possible match, error rows skipped, lock, undo, access and isolation', async ({
  request,
}) => {
  const club = await createClub(request, 'issue-1796-api')
  const otherClub = await createClub(request, 'issue-1796-other')
  try {
    const token = club.adminToken
    await createPerson(request, token, { firstName: 'Zofia', lastName: 'Kowalska', birthDate: '2015-06-12' })

    const preview = await previewImport(request, token, csvFile(familiesCsv(bulkRows())))
    expect(preview.summary).toMatchObject({ new: 1, review: NEW_ROWS + 1, error: 1 })
    let view = await currentImport(request, token, preview.id)
    expect(view).toMatchObject({ pendingDecisions: NEW_ROWS + 1, pendingPossibleMatches: 1 })
    let rows = await importRows(request, token, preview.id)
    expect(rowNo(rows, POSSIBLE_MATCH_ROW).possibleMatch).toBe(true)
    expect(rowNo(rows, 2).possibleMatch).toBe(false)
    expect(rowNo(rows, ERROR_ROW).classification).toBe('error')

    // Without the administrator grant: 403; another organization and another tenant: 404.
    const clerk = await createStaff(request, club, {
      firstName: 'Clerk',
      lastName: 'Hurt',
      birthDate: birthDateTurning(30),
    })
    await setUserFeatures(request, club, clerk.userId, ['people.view', 'people.manage', 'people.pesel.view'])
    const clerkToken = await signInAs(request, club, clerk.userId, clerk.email)
    const denied = await decideAll(request, clerkToken, preview.id, 'create', view.updatedAt)
    expect(denied.status, JSON.stringify(denied.body)).toBe(403)
    const second = await createSecondOrganization(request, club)
    for (const foreign of [second.adminToken, otherClub.adminToken]) {
      expect((await decideAll(request, foreign, preview.id, 'skip', view.updatedAt)).status).toBe(404)
    }

    // The import's lock token is required and must be current.
    const missing = await decideAll(request, token, preview.id, 'create', null)
    expect(missing.status).toBe(400)
    expect(missing.body?.code).toBe('lock_token_required')
    expect((await decideAll(request, token, preview.id, 'create', '2020-01-01T00:00:00.000Z')).status).toBe(409)
    expect((await currentImport(request, token, preview.id)).pendingDecisions).toBe(NEW_ROWS + 1)

    // "Skip all", undone through the audit log: every waiting row is back in the queue.
    const skipped = await decideAll(request, token, preview.id, 'skip', view.updatedAt)
    expect(skipped.status, JSON.stringify(skipped.body)).toBe(200)
    expect(skipped.body).toMatchObject({ action: 'skip', decided: NEW_ROWS + 1, possibleMatchRowNos: [] })
    // The import's version moved on: the old token is stale now.
    expect((await decideAll(request, token, preview.id, 'create', view.updatedAt)).status).toBe(409)
    const undoToken = (await actionLogEntries(request, token, preview.id)).find(
      (entry) => entry.commandId === 'people.imports.decide_all',
    )?.undoToken
    expect(undoToken).toBeTruthy()
    const undone = await undoByToken(request, token, String(undoToken))
    expect(undone.status(), await undone.text()).toBe(200)
    view = await currentImport(request, token, preview.id)
    expect(view.pendingDecisions).toBe(NEW_ROWS + 1)

    // "Create all": the twelve new children; the possible match waits; the error row is counted.
    const created = await decideAll(request, token, preview.id, 'create', view.updatedAt)
    expect(created.status, JSON.stringify(created.body)).toBe(200)
    expect(created.body).toMatchObject({
      action: 'create',
      decided: NEW_ROWS,
      possibleMatchRowNos: [POSSIBLE_MATCH_ROW],
      errorRowCount: 1,
    })
    // The bulk write read the rows decrypted: they are still ciphertext in the table.
    const stored = await rawImportRows(preview.id)
    expect(stored).toHaveLength(NEW_ROWS + 3)
    for (const raw of stored) expect(raw.raw ?? '').not.toContain('Hurtowa')
    rows = await importRows(request, token, preview.id, '&pending=true')
    expect(rows.map((row) => row.rowNo)).toEqual([POSSIBLE_MATCH_ROW])
    view = await currentImport(request, token, preview.id)
    expect(view).toMatchObject({ pendingDecisions: 1, pendingPossibleMatches: 1 })
    const pending = await importAction(request, token, preview.id, 'commit', view.updatedAt)
    expect(pending.status).toBe(422)
    expect(pending.body?.code).toBe('import_review_pending')

    // The one manual decision, then the commit writes the batch; the error row is skipped.
    const manual = await decideRow(request, token, preview.id, rowNo(rows, POSSIBLE_MATCH_ROW), { action: 'skip' })
    expect(manual.status, JSON.stringify(manual.body)).toBe(200)
    view = await currentImport(request, token, preview.id)
    const committed = await importAction(request, token, preview.id, 'commit', view.updatedAt)
    expect(committed.status, JSON.stringify(committed.body)).toBe(200)
    // Twelve children with their guardians, plus Ola and Anna of the identified row.
    expect(committed.body?.summary).toMatchObject({ created: 2 * NEW_ROWS + 2, skipped: 2 })
    expect(rowNo(await importRows(request, token, preview.id), IDENTIFIED_ROW).committedAt).toBeTruthy()

    // A committed import takes no bulk decision.
    const after = await decideAll(request, token, preview.id, 'skip', committed.body?.updatedAt ?? null)
    expect(after.status).toBe(409)
    expect(after.body?.code).toBe('import_already_committed')
  } finally {
    await otherClub.cleanup()
    await club.cleanup()
  }
})

test('ISSUE-1796 record page: create all with the count and a confirmation, the rows left and the error rows, 375 px', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'issue-1796-ui')
  try {
    await createPerson(request, club.adminToken, { firstName: 'Zofia', lastName: 'Kowalska', birthDate: '2015-06-12' })
    const preview = await previewImport(request, club.adminToken, csvFile(familiesCsv(bulkRows())))
    const password = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    club.adminToken = await getAuthToken(request, club.tenant.email, password)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })

    await page.goto(`/backend/people/imports/${preview.id}`)
    await expect(page.getByTestId('people-import-status')).toBeVisible()
    const bulk = page.getByTestId('people-import-bulk')
    await expect(bulk).toBeVisible()
    await expect(page.getByTestId('people-import-bulk-create')).toContainText(
      uiText('people.imports.bulk.create', { params: { count: NEW_ROWS } }),
    )
    await expect(page.getByTestId(`people-import-row-${String(POSSIBLE_MATCH_ROW)}-possible-match`)).toBeVisible()
    expect(await scanBlockingViolations(page, testInfo, { platformBaseline: true })).toEqual([])

    // The bulk bar is hidden where no row waits for a decision.
    await page.getByTestId('people-import-filter-new').click()
    await expect(bulk).toHaveCount(0)
    await page.getByTestId('people-import-filter-pending').click()
    await expect(bulk).toBeVisible()

    await page.getByTestId('people-import-bulk-create').click()
    const dialog = page.getByRole('alertdialog')
    await expect(dialog).toContainText(uiText('people.imports.bulk.confirm.create.left', { params: { count: 1 } }))
    await expect(dialog).toContainText(uiText('people.imports.bulk.confirm.errors', { params: { count: 1 } }))
    await dialog
      .getByRole('button', { name: uiText('people.imports.bulk.create', { params: { count: NEW_ROWS } }) })
      .click()

    await expect(page.getByTestId('people-import-bulk-outcome')).toBeVisible()
    await expect(page.getByTestId('people-import-bulk-left')).toContainText(String(POSSIBLE_MATCH_ROW))
    await expect(page.getByTestId('people-import-pending')).toContainText('1')
    // Only the possible match is still listed under "Needs decision".
    await expect(page.getByTestId(`people-import-row-${String(POSSIBLE_MATCH_ROW)}-decision`)).toBeVisible()
    await expect(page.getByTestId('people-import-row-2-decision')).toHaveCount(0)
    await page.getByTestId(`people-import-row-${String(POSSIBLE_MATCH_ROW)}-skip`).click()
    await expect(page.getByTestId('people-import-commit')).toBeEnabled()

    // The error rows with their reason.
    await page.getByTestId('people-import-bulk-errors').getByRole('button').click()
    await expect(page.getByTestId(`people-import-row-${String(ERROR_ROW)}-classification`)).toContainText(
      uiText('people.imports.classifications.error'),
    )
    await expectNoPageOverflow(page)
  } finally {
    await club.cleanup()
  }
})
