import { expect, test } from '@playwright/test'
import { createClub } from '../_fixtures/club'
import {
  confirmDocument,
  confirmationRows,
  documentsClubFor,
  draftDocument,
  myDocument,
  published,
} from '../_fixtures/club-documents'

// TEST-PD03 (participation declarations spec REQ-PD05, Q-PD03; #1697): the adult member confirms for themself (role
// `self`); the 16-year-old with an own account reads the document but gets 403 `club_documents_not_confirmer` for
// themself; a guardian of another child gets 403 for a child that is not theirs; nobody confirms for another adult.
test.describe.configure({ timeout: 480_000 })

test('TEST-PD03 only the adult or a guardian of a minor confirms', async ({ request }) => {
  const club = await createClub(request, 'test-pd03-who-confirms')
  try {
    const docs = await documentsClubFor(request, club)
    const id = await draftDocument(request, docs.admin, { scopeKind: 'group', groupId: docs.groupA })
    const { versionId } = await published(request, docs.admin, id)

    const self = await confirmDocument(request, docs.adult.token, id, versionId, [docs.adult.personId])
    expect(self.status, JSON.stringify(self.body)).toBe(201)
    expect(self.body?.items).toEqual([expect.objectContaining({ subjectPersonId: docs.adult.personId, created: true })])

    // The teen reads it and cannot confirm for themself.
    const teenView = await myDocument(request, docs.teen.token, id)
    expect(teenView.status, JSON.stringify(teenView.body)).toBe(200)
    expect(teenView.body?.subjects).toEqual([
      expect.objectContaining({ personId: docs.teen.personId, state: 'missing', canConfirm: false }),
    ])
    const teen = await confirmDocument(request, docs.teen.token, id, versionId, [docs.teen.personId])
    expect(teen.status).toBe(403)
    expect(teen.body?.code).toBe('club_documents_not_confirmer')

    // A guardian of another child, and anyone for another adult.
    const foreignChild = await confirmDocument(request, docs.g2.token, id, versionId, [docs.c1])
    expect(foreignChild.status).toBe(403)
    expect(foreignChild.body?.code).toBe('club_documents_not_confirmer')
    const foreignAdult = await confirmDocument(request, docs.g1.token, id, versionId, [docs.adult.personId])
    expect(foreignAdult.status).toBe(403)

    // The teen's guardian confirms for the teen.
    const guardian = await confirmDocument(request, docs.g1.token, id, versionId, [docs.teen.personId, docs.c1])
    expect(guardian.status, JSON.stringify(guardian.body)).toBe(201)
    // A repeat is idempotent.
    const again = await confirmDocument(request, docs.g1.token, id, versionId, [docs.c1])
    expect(again.body?.items).toEqual([expect.objectContaining({ subjectPersonId: docs.c1, created: false })])

    const rows = await confirmationRows(id)
    expect(rows.map((row) => [row.subject_person_id, row.by_person_id, row.by_role, row.channel]).sort()).toEqual(
      [
        [docs.adult.personId, docs.adult.personId, 'self', 'app'],
        [docs.teen.personId, docs.g1.personId, 'guardian', 'app'],
        [docs.c1, docs.g1.personId, 'guardian', 'app'],
      ].sort(),
    )
  } finally {
    await club.cleanup()
  }
})
