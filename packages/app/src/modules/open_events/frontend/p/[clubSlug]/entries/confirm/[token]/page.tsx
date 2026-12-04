import { ConfirmView } from '../../../../../../components/public/ConfirmView'

/**
 * `/p/[clubSlug]/entries/confirm/[token]` — the confirmation link of an entry (open tournaments spec P-OE3, DD-OE07;
 * #1112). Sessionless; opening it spends nothing: the entrant presses "Confirm my entry", which posts the token to
 * `POST /api/open_events/public/{club}/entries/confirm` in the body. The token is never shown.
 */
export default function ConfirmRoute({ params }: { params?: { clubSlug?: string; token?: string } }) {
  return <ConfirmView clubSlug={params?.clubSlug ?? ''} token={params?.token ?? ''} />
}
