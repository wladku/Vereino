import { expect, test } from '@playwright/test'
import { birthDateTurning, createClub, createPerson } from '../_fixtures/club'
import {
  documentOf,
  exportLogRows,
  exportPerson,
  runDataExportContributorProbe,
  section,
  type ExportDocument,
} from '../_fixtures/data-export'

// #1409: an optional module outside `DATA_EXPORT_CONTRIBUTOR_MODULES` adds its part to a person's data export. A probe
// process registers `people.dataExport.qa_fixture` and calls the real export route: the fixture's section comes after
// every listed one under its own module id (not the `people` it claims), with the subject and scope it was given and
// no secret key; its free-text field is in the review list; the existing sections are those of the running app (which
// has no such contributor); a contributor that throws fails the export (no file) as a listed one does.
test.describe.configure({ timeout: 360_000 })

/** The document without the time it was made, for comparing two exports of the same person. */
function stable(document: ExportDocument) {
  return { ...document, generatedAt: '' }
}

test('ISSUE-1409 an extra module registers a data export contributor and its section appears after the listed ones', async ({
  request,
}) => {
  const club = await createClub(request, 'issue-1409-export-extra')
  try {
    const admin = club.adminToken
    const subject = await createPerson(request, admin, {
      firstName: 'Ewa',
      lastName: 'Dodatkowa',
      birthDate: birthDateTurning(30),
      email: 'ewa-dodatkowa@example.org',
    })

    // The running app registers no extra contributor: its export is the baseline.
    const baseline = documentOf(await exportPerson(request, admin, subject))
    expect(baseline.sections.some((entry) => entry.table === 'qa_fixture_rows')).toBe(false)

    const [withFixture, throwing] = runDataExportContributorProbe(admin, subject, [
      { contributor: 'fixture' },
      { contributor: 'throwing' },
    ])

    expect(withFixture.calls).toBe(1)
    expect(withFixture.status).toBe(200)
    const document = withFixture.body as ExportDocument
    const fixture = section(document, 'qa_fixture_rows')
    expect(fixture.module).toBe('qa_fixture')
    expect(fixture.rows).toEqual([
      {
        id: `qa-fixture-${subject}`,
        personId: subject,
        tenantId: club.tenant.tenantId,
        organizationId: club.tenant.organizationId,
        note: 'Fixture free text',
      },
    ])
    // After the listed modules, among the extra modules by module id: only an extra module whose id sorts after
    // `qa_fixture` (such as `training`, #1638) may follow it. Its actor count and review item carry its module id.
    const at = document.sections.findIndex((entry) => entry.table === 'qa_fixture_rows')
    expect(document.sections.slice(at + 1).filter((entry) => entry.module <= 'qa_fixture')).toEqual([])
    expect(document.actorCounts).toContainEqual({ module: 'qa_fixture', table: 'qa_fixture_rows', count: 1 })
    expect(document.reviewRequired).toContainEqual({
      module: 'qa_fixture',
      table: 'qa_fixture_rows',
      recordId: `qa-fixture-${subject}`,
      field: 'note',
    })
    // Nothing else changed: without the fixture's part the document is the baseline, `omitted` included.
    expect(
      stable({
        ...document,
        sections: document.sections.filter((entry) => entry.module !== 'qa_fixture'),
        actorCounts: document.actorCounts.filter((entry) => entry.module !== 'qa_fixture'),
        reviewRequired: document.reviewRequired.filter((entry) => entry.module !== 'qa_fixture'),
      }),
    ).toEqual(stable(baseline))

    // A failing extra contributor fails the export: no file.
    expect(throwing.calls).toBe(1)
    expect(throwing.status).toBe(500)
    expect(throwing.body).toBeNull()

    // Every export wrote its log row first, the failed one included.
    expect(await exportLogRows(subject)).toHaveLength(3)
  } finally {
    await club.cleanup()
  }
})
