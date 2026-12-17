import { expect, test } from '@playwright/test'
import {
  at,
  clubAtAddress,
  clubFamily,
  invitationFor,
  linkThroughApi,
  memberWithPassword,
  tokenIn,
  type ClubAtAddress,
} from '../_fixtures/account-links'
import { testEmailFor } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { draftDocument, published } from '../_fixtures/club-documents'

// TEST-PD11 (participation declarations spec REQ-PD12, D-054, AC-PD11; #1698): a guardian linked between clubs A and
// B, with a ward in each; club A publishes a club-wide document. "All clubs" shows A with one document to confirm and
// nothing of it in B — no title, no document id; after the guardian confirms in A, A shows nothing either.
test.describe.configure({ mode: 'serial', timeout: 600_000 })

let app: ClubDomainApp
let clubA: ClubAtAddress
let clubB: ClubAtAddress
const cleanups: Array<() => Promise<void>> = []

test.beforeAll(async ({ request }) => {
  test.setTimeout(300_000)
  app = await startClubDomainApp({ VEREINO_ACCOUNT_LINKS: '1' })
  cleanups.push(() => app.stop())
  clubA = await clubAtAddress(request, app, 'pd11a')
  cleanups.push(() => clubA.club.cleanup())
  clubB = await clubAtAddress(request, app, 'pd11b')
  cleanups.push(() => clubB.club.cleanup())
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  for (const cleanup of cleanups.reverse()) await cleanup()
})

type Item = { kind: string; count: number; path: string }
type ActionsClub = { membershipId: string; state: string; items: Item[] }

const documents = (club: ActionsClub | undefined) =>
  club?.items.find((item) => item.kind === 'documents_unconfirmed')?.count ?? 0

test('TEST-PD11 "All clubs" counts documents to confirm per club without leaking across clubs', async ({ request }) => {
  const email = testEmailFor('Anna')
  const guardian = await memberWithPassword(request, clubA, email, 'Anna')
  const invitation = await invitationFor(request, clubB, email, 'Anna')
  const gToken = (await tokenIn(request, email, guardian.password, clubA.tenantId)).token
  expect((await linkThroughApi(request, clubA, clubB, invitation, gToken)).status).toBe(200)
  const wardA = await clubFamily(request, clubA, guardian.personId, {
    wardFirstName: 'Ola',
    groupName: 'Orliki',
    regulations: true,
    announce: false,
  })
  await clubFamily(request, clubB, invitation.personId, {
    wardFirstName: 'Kuba',
    groupName: 'Balet',
    regulations: true,
    announce: false,
  })

  const readActions = async () => {
    const result = await at<{ clubs: ActionsClub[] }>(request, 'GET', `${clubA.origin}/api/account_links/all/actions`, {
      token: gToken,
    })
    expect(result.status, JSON.stringify(result.body)).toBe(200)
    return result.body?.clubs ?? []
  }
  expect((await readActions()).map(documents)).toEqual([0, 0])

  const title = 'Deklaracja członkowska klubu A'
  const id = await draftDocument(request, clubA.club.adminToken, { kind: 'membership', title, scopeKind: 'club' })
  const { versionId } = await published(request, clubA.club.adminToken, id)

  const pending = await readActions()
  expect(pending.map((club) => club.state)).toEqual(['ok', 'ok'])
  expect(pending.map(documents)).toEqual([1, 0])
  const item = pending[0]?.items.find((entry) => entry.kind === 'documents_unconfirmed')
  expect(item?.path).toBe('/club/documents')
  const serialized = JSON.stringify(pending)
  for (const marker of [title, id, versionId]) expect(serialized).not.toContain(marker)

  const confirmed = await at<{ items?: unknown[] }>(
    request,
    'POST',
    `${clubA.origin}/api/club_documents/documents/${id}/confirmations`,
    { token: gToken, data: { versionId, subjectPersonIds: [wardA.wardPersonId] } },
  )
  expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(201)
  expect((await readActions()).map(documents)).toEqual([0, 0])

  // Club B knows nothing of A's document.
  const inB = await at(request, 'GET', `${clubB.origin}/api/club_documents/documents/${id}`, {
    token: clubB.club.adminToken,
  })
  expect(inB.status).toBe(404)
})
