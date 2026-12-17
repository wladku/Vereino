import { expect, test } from '@playwright/test'
import { createClub } from '../_fixtures/club'
import {
  confirmDocument,
  confirmationRows,
  documentDetail,
  documentsClubFor,
  draftDocument,
  myDocument,
  published,
  updateDocument,
} from '../_fixtures/club-documents'

// TEST-PD15 (participation declarations spec REQ-PD02, *Concurrency*; #1697): a guardian reads version 1; the
// administrator publishes version 2 before the guardian confirms; the confirm of version 1 answers 409
// `club_documents_version_changed` with the current version id and records nothing for version 1.
test.describe.configure({ timeout: 480_000 })

test('TEST-PD15 a confirm of a version superseded meanwhile is refused', async ({ request }) => {
  const club = await createClub(request, 'test-pd15-race')
  try {
    const docs = await documentsClubFor(request, club)
    const id = await draftDocument(request, docs.admin, { scopeKind: 'section', sectionId: docs.section })
    const v1 = await published(request, docs.admin, id)
    const read = await myDocument(request, docs.g1.token, id)
    expect(read.body?.currentVersion?.id).toBe(v1.versionId)

    const draft = await documentDetail(request, docs.admin, id)
    await updateDocument(request, docs.admin, id, { draftBody: '§1. Wersja druga.', updatedAt: draft.body?.updatedAt })
    const v2 = await published(request, docs.admin, id)

    const late = await confirmDocument(request, docs.g1.token, id, v1.versionId, [docs.c1, docs.c2])
    expect(late.status).toBe(409)
    expect(late.body?.code).toBe('club_documents_version_changed')
    expect((late.body as Record<string, unknown> | null)?.currentVersionId).toBe(v2.versionId)
    expect(await confirmationRows(id)).toEqual([])

    // The reloaded page confirms the new text.
    const reloaded = await myDocument(request, docs.g1.token, id)
    expect(reloaded.body?.currentVersion?.id).toBe(v2.versionId)
    const ok = await confirmDocument(request, docs.g1.token, id, v2.versionId, [docs.c1, docs.c2])
    expect(ok.status, JSON.stringify(ok.body)).toBe(201)
    expect((await confirmationRows(id)).map((row) => row.version_number)).toEqual([2, 2])
  } finally {
    await club.cleanup()
  }
})
