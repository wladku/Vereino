import { expect, test } from '@playwright/test'
import { createClub } from '../_fixtures/club'
import { readNotifications } from '../_fixtures/activities'
import {
  documentDetail,
  documentsClubFor,
  draftDocument,
  published,
  reminderRows,
  remindedPeople,
  updateDocument,
} from '../_fixtures/club-documents'

// TEST-PD14 (participation declarations spec REQ-PD07, DD-PD12; #1697): publishing version 1 reminds each confirmer of
// the section once — the three guardians and the adult, in the app and by e-mail —, nobody for the person without a
// birth date and guardian; the in-app notice names neither a child nor the document (the push copy is the same generic
// allow-list text); a correction reminds nobody, and a new version that asks again within 3 days reminds nobody again.
test.describe.configure({ timeout: 480_000 })

test('TEST-PD14 one reminder per confirmer at publish, none for a correction', async ({ request }) => {
  const club = await createClub(request, 'test-pd14-reminders')
  try {
    const docs = await documentsClubFor(request, club)
    const id = await draftDocument(request, docs.admin, { scopeKind: 'section', sectionId: docs.section })
    await published(request, docs.admin, id)
    const expected = [docs.g1.personId, docs.g2.personId, docs.g3.personId, docs.adult.personId].sort()
    await expect.poll(() => remindedPeople(id), { timeout: 60_000 }).toEqual(expected)
    const rows = await reminderRows(id)
    for (const personId of expected) {
      const channels = rows.filter((row) => row.idempotency_key.includes(personId)).map((row) => row.channel)
      expect(channels, personId).toContain('in_app')
      expect(channels, personId).toContain('email')
    }
    expect(rows.every((row) => row.template_id === 'club_documents.confirmation_requested')).toBe(true)
    expect(rows.some((row) => row.idempotency_key.includes(docs.nobody))).toBe(false)

    // The in-app notice is generic: no child, no document title.
    await expect
      .poll(
        async () =>
          (await readNotifications(request, docs.g1.token)).filter(
            (n) => n.type === 'club_documents.confirmation_requested',
          ).length,
        {
          timeout: 60_000,
        },
      )
      .toBe(1)
    const notice = (await readNotifications(request, docs.g1.token)).find(
      (n) => n.type === 'club_documents.confirmation_requested',
    )
    expect(JSON.stringify(notice)).not.toContain('Jan')
    expect(JSON.stringify(notice)).not.toContain('Regulamin')

    // A correction reminds nobody; a new version within 3 days neither.
    const countBefore = rows.length
    const draft = await documentDetail(request, docs.admin, id)
    await updateDocument(request, docs.admin, id, { draftBody: '§1. Poprawka.', updatedAt: draft.body?.updatedAt })
    await published(request, docs.admin, id, { asksAgain: false, changeReason: 'literówka' })
    const draft2 = await documentDetail(request, docs.admin, id)
    await updateDocument(request, docs.admin, id, {
      draftBody: '§1. Wersja trzecia.',
      updatedAt: draft2.body?.updatedAt,
    })
    await published(request, docs.admin, id, { asksAgain: true })
    await new Promise((resolve) => setTimeout(resolve, 5_000))
    expect((await reminderRows(id)).length).toBe(countBefore)
  } finally {
    await club.cleanup()
  }
})
