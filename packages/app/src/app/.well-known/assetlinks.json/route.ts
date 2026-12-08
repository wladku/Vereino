// `GET /.well-known/assetlinks.json` — the Digital Asset Links statement of the store app (Google Play spec REQ-GP04,
// DD-GP03, BR-GP3; E40-S02 #1191). Chrome fetches it from every origin the app trusts to open it full screen. The same
// statement answers on every known host: the instance's own address (`APP_URL`, the bare club domain, `www.`), a
// one-club instance, and the address of a live club; an unknown host, a label that names no club, or an unset or
// malformed `VEREINO_ANDROID_PACKAGE` / `VEREINO_ANDROID_CERT_SHA256` answer 404 (fail closed: the app then shows
// Chrome's address bar, nothing more).
//
// No session. The club check is the D-024/D-026 public-slug lookup through `clubCorePublicSite.isKnownHost` (this
// request-time caller approved as Q-GP04 on #1119, `AGENTS.md`): only a yes or no, nothing read further, no tenant
// narrowed. The statement names only the configured package and fingerprints. The check runs through the per-slug cache
// and the per-client lookup limit of `club_core/services/asset-links-host.ts` (#1261): a repeated label is answered from
// the cache, and a client over the limit gets 404 without a lookup.
import { createLogger } from '@open-mercato/shared/lib/logger'
import { requestHost } from '@/modules/club_core/lib/club-host'
import { ASSET_LINKS_CACHE_CONTROL, assetLinksStatement } from '@/modules/club_core/lib/store-app'
import { assetLinksHost } from '@/modules/club_core/services/asset-links-host'
import { apiPublicSite } from '@/modules/club_core/services/web-app'

export const dynamic = 'force-dynamic'

const logger = createLogger('club_core').child({ component: 'asset-links' })

function empty(status: 404 | 503): Response {
  return new Response(null, { status, headers: { 'Cache-Control': 'no-store' } })
}

export async function GET(request: Request): Promise<Response> {
  const statement = assetLinksStatement(process.env)
  if (!statement) return empty(404)
  const host = requestHost(request.headers.get('host'), process.env)
  if (host.kind === 'unknown') return empty(404)
  if (host.kind === 'club') {
    try {
      const answer = await assetLinksHost(request, host.slug, async () => (await apiPublicSite())?.site ?? null)
      if (answer !== 'known') return empty(404)
    } catch (error: unknown) {
      logger.warn('The asset links host check failed; answered 503', {
        errorName: error instanceof Error ? error.name : typeof error,
      })
      return empty(503)
    }
  }
  return Response.json(statement, { headers: { 'Cache-Control': ASSET_LINKS_CACHE_CONTROL } })
}
