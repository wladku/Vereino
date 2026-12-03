import { StatusView } from '../../../../../../components/public/StatusView'

/**
 * `/p/[clubSlug]/entries/status/[token]` — the status link of an entry (open tournaments spec P-OE4, DD-OE07; #1112).
 * Sessionless; the token goes to `POST /api/open_events/public/{club}/entries/status` in the body and is never shown.
 */
export default function StatusRoute({ params }: { params?: { clubSlug?: string; token?: string } }) {
  return <StatusView clubSlug={params?.clubSlug ?? ''} token={params?.token ?? ''} />
}
