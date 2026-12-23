import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import {
  createContentSecurityPolicyRequestHeaders,
  devServerLoopbackFrameAncestorOrigins,
} from '@open-mercato/shared/lib/security/contentSecurityPolicy'
import { stripeContentSecurityPolicy } from '@open-mercato/gateway-stripe/contentSecurityPolicy'
import { resolveDocumentsCollaborationCspOrigins } from '@open-mercato/documents/contentSecurityPolicy'
import {
  CROSS_SITE_REQUEST_ERROR_CODE,
  RADIX_SELECT_VIEWPORT_STYLE_HASH,
  crossSiteApiVerdict,
  framePolicy,
  requestFrameAncestors,
  withStyleHashes,
} from '@vereino/core'

// Do NOT import bootstrap here — the proxy is bundled apart from the app (it runs before bootstrap) and must not pull
// in MikroORM or the module registry. Bootstrap runs in layouts; module answers reach the proxy only through the
// global slots of `@vereino/core` (the framing resolver, #1895).
export async function proxy(req: NextRequest) {
  if (req.nextUrl.pathname === '/api' || req.nextUrl.pathname.startsWith('/api/')) {
    // S8.9, ENG-Q-11 (#744): a cookie-authenticated mutation from a foreign origin or a cross-site fetch is refused
    // before it reaches the platform API dispatcher; bearer, API-key and webhook requests are exempt.
    const verdict = crossSiteApiVerdict({
      method: req.method,
      pathname: req.nextUrl.pathname,
      header: (name) => req.headers.get(name),
      env: process.env,
    })
    if (!verdict.allowed) {
      return NextResponse.json(
        { error: 'Cross-site request refused', code: CROSS_SITE_REQUEST_ERROR_CODE },
        { status: 403, headers: { 'cache-control': 'no-store' } },
      )
    }
    return NextResponse.next()
  }
  // Per-route framing seam (#1895): a page under `/embed` may be framed by the origins the module that declares it
  // answers for this request (`clubCore.frameableRoute.<id>`, through the resolver `club_core`'s DI installs); every
  // other page, and an `/embed` page without an answer, keeps `SAMEORIGIN`.
  const framing = framePolicy({
    granted: await requestFrameAncestors({ pathname: req.nextUrl.pathname, hostHeader: req.headers.get('host') }),
    loopbackOrigins: process.env.OM_DEV_SERVER_LOOPBACK_FRAMING === '1' ? devServerLoopbackFrameAncestorOrigins : null,
  })
  // Pages get the platform CSP with a per-request nonce (Open Mercato 0.10); the root layout reads it from `x-nonce`.
  const { requestHeaders, contentSecurityPolicy } = createContentSecurityPolicyRequestHeaders(req.headers, {
    env: process.env,
    ...stripeContentSecurityPolicy,
    connectOrigins: [...stripeContentSecurityPolicy.connectOrigins, ...resolveDocumentsCollaborationCspOrigins()],
    frameAncestorOrigins: framing.frameAncestorOrigins,
  })
  requestHeaders.set('x-next-url', req.nextUrl.pathname)
  const response = NextResponse.next({ request: { headers: requestHeaders } })
  // The fixed stylesheet of Radix `Select.Viewport` gets its hash: the platform `SelectContent` passes it no nonce (#498).
  const policy = withStyleHashes(contentSecurityPolicy, [RADIX_SELECT_VIEWPORT_STYLE_HASH])
  response.headers.set('Content-Security-Policy', policy)
  // The config sends `SAMEORIGIN` on every path outside `/embed`; the proxy sends it on every page it answers, so a page
  // keeps it even when the config and the proxy read a path differently (an encoded `/embed`).
  if (framing.xFrameOptions !== null) response.headers.set('X-Frame-Options', framing.xFrameOptions)
  return response
}

// Match app routes while skipping Next internals and static assets, plus every `/api` route for the cross-site check.
// The x-next-url header lets server layouts above dynamic segments resolve the
// request pathname without receiving params, preventing full client-tree
// remounts on navigation (see issue #1083).
export const config = {
  matcher: [
    '/((?!api/|_next/|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|css|js|map|txt|xml|json|woff|woff2|ttf|eot)$).*)',
    '/api/:path*',
  ],
}
