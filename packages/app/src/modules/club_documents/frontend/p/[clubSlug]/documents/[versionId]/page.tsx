import { PublicDocumentView } from '../../../../../components/public/PublicDocumentView'

/**
 * `/p/[clubSlug]/documents/[versionId]` — the public text of a club document version (participation declarations spec
 * REQ-PD11, Q-PD17, phase 3; #1699), linked from the sign-up form's question. Sessionless; the data comes from
 * `GET /api/club_documents/public/{clubSlug}/versions/{versionId}`.
 */
export default function PublicDocumentRoute({ params }: { params?: { clubSlug?: string; versionId?: string } }) {
  return <PublicDocumentView clubSlug={params?.clubSlug ?? ''} versionId={params?.versionId ?? ''} />
}
