// The public text of a document version (participation declarations spec *API* → `/p/[club]/documents/[versionId]`,
// REQ-PD11, Q-PD17, phase 3; #1699): the page the sign-up form's question links to, so an applicant without an account
// reads the full text before ticking it. The club comes from `club_core`'s one approved slug lookup
// (`clubCorePublicSite.clubFrame`, D-024; a caller approved as Q-PD15 on #1650); the version is then read by id inside
// the organization that lookup found. An unknown slug, a club without a published page, an unknown id, a version of
// another club, of a draft, archived or deleted document, or of a group-wide document all answer the same `null`
// (404). Club texts only: no person, no count.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { ClubCorePublicSite, PublicClubFrame } from '../../club_core/services/public-site'
import { ClubDocument, ClubDocumentVersion } from '../data/entities'
import type { DocumentKind } from '../lib/documents'
import { isPublicDocument, isUuid } from '../lib/signup'
import { clubClock } from './directory'

const CLUB_CORE_PUBLIC_SITE = 'clubCorePublicSite'

export type PublicDocumentPage = {
  club: PublicClubFrame['club']
  /** The club's time zone, for the publish date. */
  timeZone: string
  version: {
    id: string
    title: string
    kind: DocumentKind
    number: number
    publishedAt: string
    asksAgain: boolean
    changeReason: string | null
    body: string
    /** Whether this is the document's current version (an older link still shows its own text). */
    current: boolean
  }
}

export async function publicDocumentPage(
  container: AwilixContainer,
  clubSlug: string,
  versionId: string,
): Promise<PublicDocumentPage | null> {
  if (!isUuid(versionId) || !container.hasRegistration(CLUB_CORE_PUBLIC_SITE)) return null
  const frame = await container.resolve<ClubCorePublicSite>(CLUB_CORE_PUBLIC_SITE).clubFrame(clubSlug)
  if (frame.status !== 'ok') return null
  const scope = { tenantId: frame.value.tenantId, organizationId: frame.value.organizationId }
  const em = container.resolve<EntityManager>('em').fork()
  const version = await em.findOne(ClubDocumentVersion, { id: versionId, ...scope })
  if (!version) return null
  const document = await em.findOne(
    ClubDocument,
    { id: version.documentId, ...scope },
    { fields: ['id', 'kind', 'status', 'scopeKind', 'currentVersionId', 'deletedAt'] },
  )
  if (!document || !isPublicDocument(document)) return null
  const { timeZone } = await clubClock(container, scope, new Date(), em)
  return {
    club: frame.value.club,
    timeZone,
    version: {
      id: version.id,
      title: version.title,
      kind: document.kind,
      number: version.number,
      publishedAt: version.publishedAt.toISOString(),
      asksAgain: version.asksAgain,
      changeReason: version.changeReason ?? null,
      body: version.body,
      current: document.currentVersionId === version.id,
    },
  }
}
