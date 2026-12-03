import { SignupForm } from '../../../../../../components/public/SignupForm'

/**
 * `/p/[clubSlug]/events/[eventSlug]/signup` — the sign-up form of an open event (open tournaments spec P-OE2; #1112).
 * Sessionless; the form reads `GET /api/open_events/public/{club}/events/{event}/form` and posts the entry.
 */
export default function SignupRoute({ params }: { params?: { clubSlug?: string; eventSlug?: string } }) {
  return <SignupForm clubSlug={params?.clubSlug ?? ''} eventSlug={params?.eventSlug ?? ''} />
}
