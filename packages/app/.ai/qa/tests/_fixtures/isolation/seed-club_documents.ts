// club_documents records of the cross-club isolation guard (#628; participation declarations spec TEST-PD09, #1697):
// the administrator publishes the rules of the academy section, and the guardian confirms them for the child in Żaki,
// so each club holds a document, a version and a confirmation the probes can address.
import type { ModuleSeed } from './seed'

export const seedClubDocuments: ModuleSeed = async ({ seeded, api }) => {
  const { refs, tokens } = seeded
  const created = await api<{ id?: string }>('POST', '/api/club_documents/documents', {
    data: {
      kind: 'rules',
      title: `Regulamin sekcji ${seeded.label}`,
      scopeKind: 'section',
      sectionId: refs.section,
      draftBody: '§1. Zajęcia odbywają się zgodnie z planem.\n§2. Uczestnik przychodzi punktualnie.',
    },
    status: 201,
  })
  refs.clubDocument = String(created.body?.id)
  const draft = await api<{ updatedAt?: string }>('GET', `/api/club_documents/documents/${refs.clubDocument}`)
  const published = await api<{ versionId?: string; updatedAt?: string }>(
    'POST',
    `/api/club_documents/documents/${refs.clubDocument}/publish`,
    { data: { asksAgain: true, updatedAt: draft.body?.updatedAt } },
  )
  refs.clubDocumentVersion = String(published.body?.versionId)
  refs.clubDocumentUpdatedAt = String(published.body?.updatedAt)
  const confirmed = await api<{ items?: Array<{ confirmationId?: string }> }>(
    'POST',
    `/api/club_documents/documents/${refs.clubDocument}/confirmations`,
    {
      token: tokens.guardian,
      data: { versionId: refs.clubDocumentVersion, subjectPersonIds: [refs.childPerson] },
      status: 201,
    },
  )
  refs.clubDocumentConfirmation = String(confirmed.body?.items?.[0]?.confirmationId)
}
