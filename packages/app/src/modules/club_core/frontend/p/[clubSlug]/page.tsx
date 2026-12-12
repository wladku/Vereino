import { PublicClubView } from '../../../components/public/PublicClubView'
import { loadPublicClub, publicClubMetadata } from '../../../components/public/public-server'
import { birthYearParam } from '../../../lib/public-finder'

type Props = {
  params?: { clubSlug?: string }
  searchParams?: Record<string, string | string[] | undefined>
}

/**
 * `/p/[clubSlug]` — the public club page P-01 (club spec DD-23, REQ-025; #29). Sessionless; the server reads it through
 * the public API, so its HTML holds the club without JavaScript, and titles it "{club} — Club page" (#487). The class
 * finder's birth year comes from `?rocznik=` (#1448), so its result is in the HTML too.
 */
export default async function PublicClubRoute({ params, searchParams }: Props) {
  const clubSlug = params?.clubSlug ?? ''
  return (
    <PublicClubView
      clubSlug={clubSlug}
      initial={await loadPublicClub(clubSlug)}
      birthYear={birthYearParam(searchParams)}
    />
  )
}

PublicClubRoute.generateMetadata = ({ params }: Props) => publicClubMetadata(params?.clubSlug ?? '')
