import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { prepareForAccessibilityScan, scanBlockingViolations } from '../_fixtures/axe'
import { createClub } from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { createGroup, roster } from '../_fixtures/groups'
import { getImport, importAction, importRows, uploadImport, type ImportView } from '../_fixtures/imports'
import { guardianships } from '../_fixtures/people'
import { uiText } from '../_fixtures/ui-text'

// #1797: the upload screen names the useful columns (the group and the PESEL among them) and offers a template file.
// A file made from the template maps every column, the group included, with no manual step, so its child goes
// straight into the group at the commit. A sheet without a group column shows the hint that children can go into
// groups; the template's own upload does not. Since #2095 the template also has the second guardian's columns: its
// example maps and imports both guardians, and a row with those columns empty imports one guardian without an error.
test.describe.configure({ timeout: 300_000 })

const GROUP = 'Orliki U8'
const TEMPLATE_FIELDS = [
  'participant.firstName',
  'participant.lastName',
  'participant.birthDate',
  'participant.pesel',
  'participant.externalId',
  'guardian1.firstName',
  'guardian1.lastName',
  'guardian1.email',
  'guardian1.phone',
  'guardian2.firstName',
  'guardian2.lastName',
  'guardian2.email',
  'guardian2.phone',
  'group',
]

test('ISSUE-1797 import template: the upload screen names the columns, the template maps the group and imports into it', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'issue-1797-template')
  try {
    page.setDefaultTimeout(30_000)
    const password = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    club.adminToken = await getAuthToken(request, club.tenant.email, password)
    const token = club.adminToken
    const academy = await createStructure(request, token, 'sections', { name: 'Akademia piłkarska' })
    const groupId = await createGroup(request, token, { sectionId: academy, name: GROUP, kind: 'team' })
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })

    await page.goto('/backend/people/imports')
    const upload = page.getByTestId('people-import-upload')
    await expect(page.getByTestId('people-import-columns')).toHaveText(uiText('people.imports.upload.columns'))

    // A sheet without a group column: the mapping step says children can go straight into groups.
    const fileInput = upload.locator('input[type="file"]')
    await fileInput.setInputFiles({
      name: 'bez-grupy.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('Imię;Nazwisko\r\nOla;Nowa\r\n', 'utf8'),
    })
    await expect(page.getByTestId('people-import-group-hint')).toHaveText(uiText('people.imports.upload.groupHint'))
    const violations = await scanBlockingViolations(page, testInfo, { platformBaseline: true })
    expect(violations).toEqual([])
    await upload.getByRole('button', { name: uiText('people.imports.upload.reset') }).click()

    // The template: the recognised headers and one example row; the administrator writes an existing group into it.
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('people-import-template').click(),
    ])
    expect(download.suggestedFilename()).toBe('people-import-template.csv')
    const template = await readFile(await download.path(), 'utf8')
    expect(template.startsWith('\uFEFF')).toBe(true)
    const [header, example] = template.slice(1).split('\r\n')
    expect(header.split(';')).toHaveLength(TEMPLATE_FIELDS.length)
    const cells = example.split(';')
    cells[TEMPLATE_FIELDS.indexOf('group')] = GROUP
    await fileInput.setInputFiles({
      name: 'szablon.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(`\uFEFF${header}\r\n${cells.join(';')}\r\n`, 'utf8'),
    })

    // Every template column is mapped without a manual step, the group included; no hint.
    const headerCells = header.split(';')
    for (const [index, field] of TEMPLATE_FIELDS.entries()) {
      await expect(page.getByTestId(`people-import-map-${field}`)).toContainText(headerCells[index])
    }
    await expect(page.getByTestId('people-import-group-hint')).toHaveCount(0)
    await page.getByTestId('people-import-preview').click()
    await expect(page.getByTestId('people-import-status')).toBeVisible()
    await expect(page.getByTestId('people-import-row-2-membership')).toContainText(
      uiText('people.imports.membership.group_found'),
    )

    // The commit puts the template's child straight into the group.
    const importId = page.url().split('/').at(-1) as string
    const current = (await getImport(request, token, importId)).body as ImportView
    const committed = await importAction(request, token, importId, 'commit', current.updatedAt)
    expect(committed.status, JSON.stringify(committed.body)).toBe(200)
    await expect
      .poll(async () => (await importRows(request, token, importId))[0]?.membershipStatus)
      .toBe('membership_created')
    const members = await roster(request, token, groupId)
    expect(members.status).toBe(200)
    expect(members.items).toHaveLength(1)

    // Both guardians of the template's example are created and linked to the child.
    const family = await guardianships(request, token, `personId=${members.items[0].personId ?? ''}`)
    expect(family.status).toBe(200)
    expect(family.items).toHaveLength(2)

    // Negative: the same row with the second guardian's columns left empty has no second guardian and no error.
    const single = cells.map((cell, index) => (TEMPLATE_FIELDS[index].startsWith('guardian2.') ? '' : cell))
    single[TEMPLATE_FIELDS.indexOf('participant.externalId')] = 'PRZYKLAD-2'
    single[TEMPLATE_FIELDS.indexOf('participant.firstName')] = 'Ola'
    const uploaded = await uploadImport(
      request,
      token,
      {
        name: 'jeden-rodzic.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(`\uFEFF${header}\r\n${single.join(';')}\r\n`, 'utf8'),
      },
      Object.fromEntries(TEMPLATE_FIELDS.map((field, index) => [field, index])),
    )
    expect(uploaded.status, JSON.stringify(uploaded.body)).toBe(201)
    const [singleRow] = await importRows(request, token, uploaded.body?.id as string)
    expect(singleRow.errorCode).toBeNull()
    expect(singleRow.values?.persons.guardian1).toBeTruthy()
    expect(singleRow.values?.persons.guardian2 ?? null).toBeNull()
    const cancelled = await importAction(
      request,
      token,
      uploaded.body?.id as string,
      'cancel',
      uploaded.body?.updatedAt ?? null,
    )
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200)
  } finally {
    await club.cleanup()
  }
})
