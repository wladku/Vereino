import { expect, test } from '@playwright/test'
import { calendarDate, createClub } from '../_fixtures/club'
import {
  SAMPLE_BODY,
  copyDocument,
  documentDetail,
  documentsClubFor,
  draftDocument,
  pendingCount,
  published,
  statesOf,
} from '../_fixtures/club-documents'

// TEST-PD12 (participation declarations spec J-PD07, REQ-PD01, DD-PD07, AC-PD01; #1698): a term declaration whose
// `valid_until` was yesterday asks nobody; "Copy for the next term" makes a draft with the same kind, scope and text and
// the new dates; once published it asks everyone in scope again. Only the administrator copies.
test.describe.configure({ timeout: 480_000 })

test('TEST-PD12 a past term asks nobody, its copy asks everyone in scope', async ({ request }) => {
  const club = await createClub(request, 'test-pd12-copy')
  try {
    const docs = await documentsClubFor(request, club)
    const id = await draftDocument(request, docs.admin, {
      kind: 'term_participation',
      title: 'Deklaracja uczestnictwa 2025/26',
      scopeKind: 'section',
      sectionId: docs.section,
      validFrom: calendarDate(-300),
      validUntil: calendarDate(-1),
    })
    await published(request, docs.admin, id)
    expect(await pendingCount(request, docs.g1.token)).toBe(0)
    expect(await pendingCount(request, docs.adult.token)).toBe(0)

    // Only the administrator copies.
    expect((await copyDocument(request, docs.g1.token, id, {})).status).toBe(403)
    const inverted = await copyDocument(request, docs.admin, id, {
      validFrom: calendarDate(30),
      validUntil: calendarDate(1),
    })
    expect(inverted.status, JSON.stringify(inverted.body)).toBe(422)

    const copied = await copyDocument(request, docs.admin, id, {
      title: 'Deklaracja uczestnictwa 2026/27',
      validFrom: calendarDate(),
      validUntil: calendarDate(300),
    })
    expect(copied.status, JSON.stringify(copied.body)).toBe(201)
    const copyId = String(copied.body?.id)
    expect(copyId).not.toBe(id)
    const draft = await documentDetail(request, docs.admin, copyId)
    expect(draft.status, JSON.stringify(draft.body)).toBe(200)
    expect(draft.body).toMatchObject({
      kind: 'term_participation',
      title: 'Deklaracja uczestnictwa 2026/27',
      scopeKind: 'section',
      sectionId: docs.section,
      status: 'draft',
      draftBody: SAMPLE_BODY,
      validFrom: calendarDate(),
      validUntil: calendarDate(300),
      versions: [],
    })
    // A draft asks nobody yet.
    expect(await pendingCount(request, docs.g1.token)).toBe(0)

    const { askedCount } = await published(request, docs.admin, copyId)
    const states = await statesOf(request, docs.admin, copyId)
    expect(askedCount).toBe(states.size)
    expect(states.get(docs.c1)?.state).toBe('missing')
    expect(states.get(docs.adult.personId)?.state).toBe('missing')
    expect(await pendingCount(request, docs.g1.token)).toBe(1)
    expect(await pendingCount(request, docs.adult.token)).toBe(1)
    // The source stays as it was.
    expect((await documentDetail(request, docs.admin, id)).body).toMatchObject({ status: 'published' })
  } finally {
    await club.cleanup()
  }
})
