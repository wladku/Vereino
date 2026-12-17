import { expect, test } from '@playwright/test'
import { call, createClub } from '../_fixtures/club'
import {
  documentDetail,
  documentStatus,
  documentsClubFor,
  draftDocument,
  myDocument,
  myDocuments,
  published,
  updateDocument,
} from '../_fixtures/club-documents'

// TEST-PD01 (participation declarations spec REQ-PD01, REQ-PD06; #1697), API part: the administrator writes a section
// rules draft — members do not see it, a stale `updatedAt` answers 409 — and publishes it; version 1 is immutable (an
// edit changes the draft only, no route edits a version) and `askedCount` equals the participants of the section; the status table counts every
// participant, and the adult without a birth date and without a guardian reads "no confirmer". A section of the other
// club answers 404, the scope ids that do not fit the scope kind 422.
test.describe.configure({ timeout: 480_000 })

test('TEST-PD01 a published section document asks every participant; the status table matches', async ({ request }) => {
  const club = await createClub(request, 'test-pd01-publish')
  try {
    const docs = await documentsClubFor(request, club)
    const { admin } = docs
    const id = await draftDocument(request, admin, { scopeKind: 'section', sectionId: docs.section })

    // A draft is invisible to members.
    expect((await myDocuments(request, docs.g1.token)).body?.items).toEqual([])
    expect((await myDocument(request, docs.g1.token, id)).status).toBe(404)

    // Edits with a stale version token are refused.
    const first = await documentDetail(request, admin, id)
    const edited = await updateDocument(request, admin, id, {
      title: 'Regulamin Pływanie',
      updatedAt: first.body?.updatedAt,
    })
    expect(edited.status, JSON.stringify(edited.body)).toBe(200)
    const stale = await updateDocument(request, admin, id, { title: 'Stary', updatedAt: first.body?.updatedAt })
    expect(stale.status).toBe(409)

    // Invalid scopes.
    const mismatch = await updateDocument(request, admin, id, {
      scopeKind: 'group',
      sectionId: docs.section,
      updatedAt: edited.body?.updatedAt,
    })
    expect(mismatch.status, JSON.stringify(mismatch.body)).toBe(422)
    expect(mismatch.body?.code).toBe('club_documents_invalid')

    // Publish version 1: everyone of the section is asked (C1, C2, C3, the adult, the teen, the person without a birth date).
    const v1 = await published(request, admin, id)
    expect(v1).toMatchObject({ number: 1, askedCount: 6 })
    const detail = await documentDetail(request, admin, id)
    expect(detail.body).toMatchObject({ status: 'published', currentVersionId: v1.versionId, draftBody: null })
    expect(detail.body?.versions).toEqual([expect.objectContaining({ id: v1.versionId, number: 1, asksAgain: true })])

    // The version is immutable: editing the document changes only the next draft.
    const before = detail.body?.versions[0].bodySha256
    const changed = await updateDocument(request, admin, id, {
      draftBody: 'Nowa treść',
      updatedAt: detail.body?.updatedAt,
    })
    expect(changed.status, JSON.stringify(changed.body)).toBe(200)
    const after = await documentDetail(request, admin, id)
    expect(after.body?.versions[0].bodySha256).toBe(before)
    expect(after.body?.draftBody).toBe('Nowa treść')
    // Kind and scope are fixed after the first publish.
    const rescoped = await updateDocument(request, admin, id, {
      scopeKind: 'club',
      sectionId: null,
      updatedAt: after.body?.updatedAt,
    })
    expect(rescoped.status).toBe(409)
    expect(rescoped.body?.code).toBe('club_documents_wrong_status')

    // The status table: 6 in scope, 5 missing, 1 without anybody who may confirm.
    const status = await documentStatus(request, admin, id)
    expect(status.status, JSON.stringify(status.body)).toBe(200)
    expect(status.body?.counts).toEqual({ inScope: 6, confirmed: 0, missing: 5, no_confirmer: 1 })
    expect(status.body?.items.find((row) => row.personId === docs.nobody)?.state).toBe('no_confirmer')
    const groupB = await documentStatus(request, admin, id, `&groupId=${docs.groupB}`)
    expect(groupB.body?.items.map((row) => row.personId)).toEqual([docs.c2])
    const missingOnly = await documentStatus(request, admin, id, '&state=no_confirmer')
    expect(missingOnly.body?.items.map((row) => row.personId)).toEqual([docs.nobody])

    // The family of the other section is not asked.
    expect((await myDocuments(request, docs.other.token)).body?.items).toEqual([])

    // A member reaches nothing of the panel.
    expect((await documentStatus(request, docs.g1.token, id)).status).toBe(403)
    const memberPublish = await call(request, 'POST', `/api/club_documents/documents/${id}/publish`, docs.g1.token, {
      data: { updatedAt: after.body?.updatedAt },
    })
    expect(memberPublish.status).toBe(403)
    // No route edits a version: the print route answers reads only.
    const versionPut = await call(request, 'PUT', `/api/club_documents/versions/${v1.versionId}/print`, admin, {
      data: { body: 'x' },
    })
    expect(versionPut.status).toBeGreaterThanOrEqual(400)
  } finally {
    await club.cleanup()
  }
})
