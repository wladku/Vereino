import { expect, test } from '@playwright/test'
import { createClub } from '../_fixtures/club'
import {
  confirmDocument,
  documentsClubFor,
  draftDocument,
  documentDetail,
  publishDocument,
  published,
  statesOf,
  updateDocument,
} from '../_fixtures/club-documents'

// TEST-PD04 (participation declarations spec REQ-PD02, DD-PD05; #1697): version 1 confirmed by every confirmer of
// group A; version 2 that asks again makes everyone missing; a correction without a reason answers 422
// `club_documents_reason_required`; version 3 as a correction with a reason keeps the version 2 confirmers confirmed;
// a confirm with the version 2 id after version 3 answers 409 `club_documents_version_changed`.
test.describe.configure({ timeout: 480_000 })

test('TEST-PD04 a new version asks again, a correction does not', async ({ request }) => {
  const club = await createClub(request, 'test-pd04-versions')
  try {
    const docs = await documentsClubFor(request, club)
    const { admin } = docs
    const id = await draftDocument(request, admin, { scopeKind: 'group', groupId: docs.groupA })
    const v1 = await published(request, admin, id)
    const confirmAll = async (versionId: string) => {
      for (const [token, subjects] of [
        [docs.g1.token, [docs.c1, docs.teen.personId]],
        [docs.g2.token, [docs.c3]],
        [docs.adult.token, [docs.adult.personId]],
      ] as const) {
        const result = await confirmDocument(request, token, id, versionId, [...subjects])
        expect(result.status, JSON.stringify(result.body)).toBe(201)
      }
    }
    await confirmAll(v1.versionId)
    const confirmable = [docs.c1, docs.teen.personId, docs.c3, docs.adult.personId]
    let states = await statesOf(request, admin, id)
    for (const personId of confirmable) expect(states.get(personId)?.state).toBe('confirmed')

    // Version 2 asks again.
    const draft = await documentDetail(request, admin, id)
    await updateDocument(request, admin, id, { draftBody: '§1. Nowe zasady.', updatedAt: draft.body?.updatedAt })
    const v2 = await published(request, admin, id, { asksAgain: true })
    expect(v2.number).toBe(2)
    states = await statesOf(request, admin, id)
    for (const personId of confirmable) expect(states.get(personId)?.state).toBe('missing')
    await confirmAll(v2.versionId)

    // A correction needs a reason.
    const draft3 = await documentDetail(request, admin, id)
    await updateDocument(request, admin, id, {
      draftBody: '§1. Nowe zasady, poprawione.',
      updatedAt: draft3.body?.updatedAt,
    })
    const noReason = await publishDocument(request, admin, id, { asksAgain: false })
    expect(noReason.status).toBe(422)
    expect(noReason.body?.code).toBe('club_documents_reason_required')
    const v3 = await published(request, admin, id, { asksAgain: false, changeReason: 'poprawka literówki' })
    expect(v3).toMatchObject({ number: 3, askedCount: 0 })
    states = await statesOf(request, admin, id)
    for (const personId of confirmable) {
      expect(states.get(personId)).toMatchObject({ state: 'confirmed', versionNumber: 2 })
    }
    const detail = await documentDetail(request, admin, id)
    expect(detail.body?.versions[0]).toMatchObject({ number: 3, asksAgain: false, changeReason: 'poprawka literówki' })

    // The superseded version cannot be confirmed any more.
    const late = await confirmDocument(request, docs.g1.token, id, v2.versionId, [docs.c1])
    expect(late.status).toBe(409)
    expect(late.body?.code).toBe('club_documents_version_changed')
  } finally {
    await club.cleanup()
  }
})
