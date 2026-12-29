import { expect, test, type APIRequestContext } from '@playwright/test'
import { undoByToken } from '@open-mercato/core/helpers/integration/undoHarness'
import { getAuthToken } from '../_fixtures/auth'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { OPTIMISTIC_LOCK_HEADER, actionLogs, birthDateTurning, call, createClub, createPerson } from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { createGroup, roster } from '../_fixtures/groups'
import {
  PESEL_EXISTING_CHILD,
  PESEL_NEW_CHILD,
  PESEL_RENAMED_CHILD,
  csvFile,
  familiesCsv,
  getImport,
  importAction,
  previewImport,
  type ImportView,
  type SheetCell,
} from '../_fixtures/imports'
import { actionLogEntries, createGuardianship, guardianships, updateGuardianship } from '../_fixtures/people'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-2102 (gap analysis round 4, P49): "Undo import" takes a committed people import back as a whole — the persons,
// family links and group memberships it created are removed, the persons it matched stay — and is refused with the
// reasons, changing nothing, while a created person has a record outside the import. An import that is not committed,
// one undone already and another club's import are refused. The page confirms with the counts, lists the reasons of a
// refusal and passes axe in light and dark at 375 px. Only the fictional example club's families.
test.describe.configure({ timeout: 300_000 })

type UndoAnswer = ImportView & {
  code?: string
  reasons?: { code: string; personId?: string; rowNo?: number; module?: string }[]
  total?: number
  undo?: { removedPersons: number; removedGuardianships: number; removedMemberships: number; keptPersons: number }
}

/** A sheet row: the child, one guardian and the group (`FAMILY_HEADER`). */
function sheetRow(
  child: [string, string, string, string],
  guardian: [string, string, string | null] | null,
  group: string | null,
): SheetCell[] {
  return [...child, guardian?.[0] ?? null, guardian?.[1] ?? null, guardian?.[2] ?? null, null, group]
}

async function current(request: APIRequestContext, token: string, id: string): Promise<ImportView> {
  const result = await getImport(request, token, id)
  expect(result.status, JSON.stringify(result.body)).toBe(200)
  return result.body as ImportView
}

async function commit(request: APIRequestContext, token: string, id: string): Promise<void> {
  const result = await importAction(request, token, id, 'commit', (await current(request, token, id)).updatedAt)
  expect(result.status, JSON.stringify(result.body)).toBe(200)
}

function undo(request: APIRequestContext, token: string, id: string, lockToken: string | null) {
  return call<UndoAnswer>(request, 'POST', `/api/people/imports/${id}/undo`, token, {
    headers: lockToken ? { [OPTIMISTIC_LOCK_HEADER]: lockToken } : {},
  })
}

async function undoNow(request: APIRequestContext, token: string, id: string) {
  return undo(request, token, id, (await current(request, token, id)).updatedAt)
}

/** The persons the commit created and matched, from its audit entry (ids only). */
async function committedIds(request: APIRequestContext, token: string, importId: string) {
  const entry = (await actionLogs(request, token, importId)).find((item) => item.commandId === 'people.imports.commit')
  return {
    created: (entry?.context?.createdPersonIds as string[] | undefined) ?? [],
    matched: (entry?.context?.matchedPersonIds as string[] | undefined) ?? [],
    guardianships: (entry?.context?.guardianshipIds as string[] | undefined) ?? [],
  }
}

async function personStatus(request: APIRequestContext, token: string, id: string): Promise<number> {
  return (await call(request, 'GET', `/api/people/persons/${id}`, token)).status
}

test('ISSUE-2102 the undo removes what the import created and keeps matched persons; a person with a record outside the import refuses it and nothing changes', async ({
  request,
}) => {
  const club = await createClub(request, 'issue-2102-api')
  const otherClub = await createClub(request, 'issue-2102-other')
  try {
    const token = club.adminToken
    const section = await createStructure(request, token, 'sections', { name: 'Akademia piłkarska' })
    const orliki = await createGroup(request, token, { sectionId: section, name: 'Orliki U8', kind: 'team' })
    // Zofia is already in the club: the import matches her and links her new guardian.
    const zofia = await createPerson(request, token, {
      firstName: 'Zofia',
      lastName: 'Kowalska',
      birthDate: '2015-06-12',
      pesel: PESEL_EXISTING_CHILD,
    })
    const first = await previewImport(
      request,
      token,
      csvFile(
        familiesCsv([
          sheetRow(
            ['Ola', 'Nowa', '2016-05-01', PESEL_NEW_CHILD],
            ['Anna', 'Nowa', 'anna.nowa@example.org'],
            'Orliki U8',
          ),
          sheetRow(['Zofia', 'Kowalska', '2015-06-12', PESEL_EXISTING_CHILD], ['Maria', 'Kowalska', null], null),
        ]),
      ),
    )
    // An import that is not committed yet has nothing to undo.
    const early = await undoNow(request, token, first.id)
    expect(early.status, JSON.stringify(early.body)).toBe(409)
    expect(early.body?.code).toBe('import_not_committed')
    await commit(request, token, first.id)
    const second = await previewImport(
      request,
      token,
      csvFile(
        familiesCsv([
          sheetRow(
            ['Tomasz', 'Nowak', '2010-11-01', PESEL_RENAMED_CHILD],
            ['Jan', 'Nowak', 'jan.nowak@example.org'],
            null,
          ),
        ]),
      ),
    )
    await commit(request, token, second.id)
    const firstIds = await committedIds(request, token, first.id)
    expect(firstIds.created).toHaveLength(3)
    expect(firstIds.matched).toEqual([zofia])
    expect(firstIds.guardianships).toHaveLength(2)
    const secondIds = await committedIds(request, token, second.id)
    expect(secondIds.created).toHaveLength(2)

    // Tomasz gets a family link outside the import: the second import's undo is refused with that reason.
    const tomasz = (
      await call<{ items?: { id: string; firstName: string }[] }>(
        request,
        'GET',
        `/api/people/persons?pageSize=100&lastName=Nowak`,
        token,
      )
    ).body?.items?.find((item) => item.firstName === 'Tomasz')?.id as string
    expect(secondIds.created).toContain(tomasz)
    const uncle = await createPerson(request, token, {
      firstName: 'Piotr',
      lastName: 'Nowak',
      birthDate: birthDateTurning(40),
    })
    await createGuardianship(request, token, {
      guardianPersonId: uncle,
      wardPersonId: tomasz,
      relation: 'legal_guardian',
      validFrom: '2026-01-01',
    })
    // Without the lock token nothing happens.
    const unlocked = await undo(request, token, second.id, null)
    expect(unlocked.status, JSON.stringify(unlocked.body)).toBe(400)
    const blocked = await undoNow(request, token, second.id)
    expect(blocked.status, JSON.stringify(blocked.body)).toBe(409)
    expect(blocked.body?.code).toBe('import_undo_blocked')
    expect(blocked.body?.reasons).toEqual([{ code: 'guardianships', personId: tomasz, rowNo: 2 }])
    expect(blocked.body?.total).toBe(1)
    // All or nothing: the import, both its persons and its link are still there.
    expect((await current(request, token, second.id)).status).toBe('committed')
    for (const id of secondIds.created) expect(await personStatus(request, token, id)).toBe(200)
    expect((await guardianships(request, token, `wardPersonId=${tomasz}`)).items).toHaveLength(2)
    // The import's own link to Tomasz is edited (primary payer): a decision made after the import, listed too.
    const importLink = (await guardianships(request, token, `wardPersonId=${tomasz}`)).items.find(
      (item) => item.guardianPersonId !== uncle,
    )
    expect(importLink).toBeTruthy()
    // An edit counts only more than EDIT_TOLERANCE_MS (1 s) after the link's creation: a person edits it later, the
    // test may be faster.
    await new Promise((resolve) => setTimeout(resolve, 1500))
    const edited = await updateGuardianship(
      request,
      token,
      { id: String(importLink?.id), isPrimaryPayer: !importLink?.isPrimaryPayer },
      importLink?.updatedAt,
    )
    expect(edited.status, JSON.stringify(edited.body)).toBe(200)
    const blockedAgain = await undoNow(request, token, second.id)
    expect(blockedAgain.status, JSON.stringify(blockedAgain.body)).toBe(409)
    expect(blockedAgain.body?.reasons).toEqual(
      expect.arrayContaining([
        { code: 'guardianships', personId: tomasz, rowNo: 2 },
        { code: 'guardianship_changed', personId: tomasz, rowNo: 2 },
      ]),
    )

    // Another club's import answers like an unknown one.
    const foreign = await previewImport(
      request,
      otherClub.adminToken,
      csvFile(familiesCsv([sheetRow(['Ola', 'Nowa', '2016-05-01', PESEL_NEW_CHILD], null, null)])),
    )
    await commit(request, otherClub.adminToken, foreign.id)
    const refused = await undo(
      request,
      token,
      foreign.id,
      (await current(request, otherClub.adminToken, foreign.id)).updatedAt,
    )
    expect(refused.status, JSON.stringify(refused.body)).toBe(404)
    expect((await current(request, otherClub.adminToken, foreign.id)).status).toBe('committed')

    // The first import is undone: its three persons, two links and the membership go; Zofia stays.
    const membership = (await roster(request, token, orliki)).items
    expect(membership).toHaveLength(1)
    const done = await undoNow(request, token, first.id)
    expect(done.status, JSON.stringify(done.body)).toBe(200)
    expect(done.body).toMatchObject({
      status: 'undone',
      undo: { removedPersons: 3, removedGuardianships: 2, removedMemberships: 1, keptPersons: 1 },
    })
    for (const id of firstIds.created) expect(await personStatus(request, token, id)).toBe(404)
    expect(await personStatus(request, token, zofia)).toBe(200)
    expect((await guardianships(request, token, `wardPersonId=${zofia}`)).items).toEqual([])
    expect((await roster(request, token, orliki)).items).toEqual([])
    // The second import and the other club are untouched.
    for (const id of secondIds.created) expect(await personStatus(request, token, id)).toBe(200)
    expect((await current(request, otherClub.adminToken, foreign.id)).status).toBe('committed')
    // Audited: the undo names what it removed and kept; the membership has its own removal entry.
    const entry = (await actionLogs(request, token, first.id)).find((item) => item.commandId === 'people.imports.undo')
    expect(entry?.context).toMatchObject({ actingRole: 'club_admin', keptPersonIds: [zofia] })
    expect([...((entry?.context?.removedPersonIds as string[] | undefined) ?? [])].sort()).toEqual(
      [...firstIds.created].sort(),
    )
    expect(entry?.context?.removedMembershipIds).toEqual([membership[0].id])
    const removal = (await actionLogs(request, token, membership[0].id)).find(
      (item) => item.commandId === 'groups.memberships.delete',
    )
    expect(removal).toBeTruthy()
    // Undoing that removal from the audit log is refused: its person is gone, and nothing comes back.
    const removalEntry = (await actionLogEntries(request, token, membership[0].id)).find(
      (item) => item.commandId === 'groups.memberships.delete',
    )
    expect(removalEntry?.undoToken).toBeTruthy()
    const restore = await undoByToken(request, token, String(removalEntry?.undoToken))
    expect(restore.status(), await restore.text()).toBe(422)
    expect((await roster(request, token, orliki)).items).toEqual([])

    // A second undo is refused.
    const again = await undoNow(request, token, first.id)
    expect(again.status, JSON.stringify(again.body)).toBe(409)
    expect(again.body?.code).toBe('import_undone')
  } finally {
    await otherClub.cleanup()
    await club.cleanup()
  }
})

test('ISSUE-2102 import page: "Undo import" confirms with the counts, lists the reasons of a refusal and shows the undone import; axe in light and dark at 375 px', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'issue-2102-page')
  try {
    page.setDefaultTimeout(30_000)
    const password = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    club.adminToken = await getAuthToken(request, club.tenant.email, password)
    const token = club.adminToken
    const preview = await previewImport(
      request,
      token,
      csvFile(
        familiesCsv([
          sheetRow(['Ola', 'Nowa', '2016-05-01', PESEL_NEW_CHILD], ['Anna', 'Nowa', 'anna.nowa@example.org'], null),
        ]),
      ),
    )
    await commit(request, token, preview.id)
    const ids = await committedIds(request, token, preview.id)
    const ola = (
      await call<{ items?: { id: string; firstName: string }[] }>(
        request,
        'GET',
        `/api/people/persons?pageSize=100&lastName=Nowa`,
        token,
      )
    ).body?.items?.find((item) => item.firstName === 'Ola')?.id as string
    // Ola's aunt is linked outside the import: the first undo is refused.
    const aunt = await createPerson(request, token, {
      firstName: 'Ewa',
      lastName: 'Nowa',
      birthDate: birthDateTurning(35),
    })
    await createGuardianship(request, token, {
      guardianPersonId: aunt,
      wardPersonId: ola,
      relation: 'legal_guardian',
      validFrom: '2026-01-01',
    })
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    const violations: Record<string, unknown> = {}
    const ready = () => expect(page.getByTestId('people-import-status')).toBeVisible()
    await page.goto(`/backend/people/imports/${preview.id}`)
    await ready()

    await page.getByTestId('people-import-undo').click()
    const dialog = page.getByRole('alertdialog')
    // The confirmation names what the import created: 2 people, 1 family link, no membership.
    await expect(dialog).toContainText(uiText('people.imports.confirm.undo.title'))
    await expect(dialog).toContainText(
      uiText('people.imports.confirm.undo.text', { params: { persons: 2, links: 1, memberships: 0 } }),
    )
    await page.screenshot({ path: testInfo.outputPath('undo-confirm.png') })
    await dialog.getByRole('button', { name: uiText('people.imports.actions.undo') }).click()
    const notice = page.getByTestId('people-import-undo-blocked')
    await expect(notice).toBeVisible()
    await expect(page.getByTestId('people-import-undo-reason')).toHaveCount(1)
    await expect(page.getByTestId('people-import-undo-reason')).toContainText(
      uiText('people.imports.undo.reason.guardianships'),
    )
    await expect(page.getByTestId('people-import-undo-reason-person')).toHaveAttribute(
      'href',
      `/backend/people/persons/${ola}`,
    )
    await expect(page.getByTestId('people-import-status')).toContainText(uiText('people.imports.status.committed'))
    await page.screenshot({ path: testInfo.outputPath('undo-blocked.png'), fullPage: true })
    Object.assign(violations, await scanInColorSchemes(page, testInfo, 'blocked', ready, { platformBaseline: true }))

    // A second import without such a record is undone from the page.
    const clean = await previewImport(
      request,
      token,
      csvFile(
        familiesCsv([sheetRow(['Tomasz', 'Nowak', '2010-11-01', PESEL_RENAMED_CHILD], ['Jan', 'Nowak', null], null)]),
      ),
    )
    await commit(request, token, clean.id)
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await page.goto(`/backend/people/imports/${clean.id}`)
    await ready()
    await page.getByTestId('people-import-undo').click()
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: uiText('people.imports.actions.undo') })
      .click()
    await expect(page.getByTestId('people-import-status')).toContainText(uiText('people.imports.status.undone'))
    await expect(page.getByTestId('people-import-undone')).toBeVisible()
    await expect(page.getByTestId('people-import-undo')).toHaveCount(0)
    await page.screenshot({ path: testInfo.outputPath('undo-done.png'), fullPage: true })
    Object.assign(violations, await scanInColorSchemes(page, testInfo, 'undone', ready, { platformBaseline: true }))
    await expectNoPageOverflow(page)
    // The refused import still holds its persons.
    for (const id of ids.created) expect(await personStatus(request, token, id)).toBe(200)
    expect(violations).toEqual({})
  } finally {
    await club.cleanup()
  }
})
