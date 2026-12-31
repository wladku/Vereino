import type { NextConfig } from 'next'
import { builtinModules } from 'node:module'
import { resolveAllowedDevOrigins } from './src/lib/dev-origins'
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants'
import { telemetryServerExternalPackages } from '@open-mercato/telemetry/nextjs-config'
import {
  createContentSecurityPolicy,
  devServerLoopbackFrameAncestorOrigins,
} from '@open-mercato/shared/lib/security/contentSecurityPolicy'
import { stripeContentSecurityPolicy } from '@open-mercato/gateway-stripe/contentSecurityPolicy'
import { resolveDocumentsCollaborationCspOrigins } from '@open-mercato/documents/contentSecurityPolicy'
import { openMercatoServerExternalPackages } from '@open-mercato/shared/lib/nextjs/server-external-packages'
import { parseBooleanWithDefault } from '@open-mercato/shared/lib/boolean'
import { resolveGuidedTourFrameAncestors } from '@open-mercato/shared/lib/guided-tours/frame-ancestors'

const isDevelopment = process.env.NODE_ENV !== 'production'
const isCiGateBuild = process.env.OM_SKIP_NEXT_BUILD_TYPECHECK === '1'
const allowedDevOrigins = isDevelopment ? resolveAllowedDevOrigins() : []

// Defensive hardening (refs #6132): `transpilePackages` below makes
// webpack/Turbopack process these packages' TypeScript source as first-party
// bundled code instead of treating them as opaque node_modules externals,
// which can skip the default server-target externalization for `node:`
// -prefixed builtin imports (e.g. `node:crypto` in @open-mercato/core's auth
// token hashing) in some bundler/version combinations — webpack would throw
// UnhandledSchemeError and Turbopack would hang. The bare specifier form
// (`crypto`) is unaffected, so rewrite `node:<name>` to `<name>` for every
// Node builtin rather than editing every affected import. This is a no-op
// when the bundler already resolves `node:` imports correctly.
const nodeProtocolResolveAlias = Object.fromEntries(
  builtinModules
    .filter((name) => !name.startsWith('_') && !name.startsWith('node:'))
    .map((name) => [`node:${name}`, name]),
)

// The CSP comes from the platform (Open Mercato 0.10): production allows no inline script, no eval and no other
// origin beyond the Stripe ones; `src/proxy.ts` re-emits it on every page with a per-request nonce, which the root
// layout hands to its inline scripts. Development keeps `'unsafe-inline'` and `'unsafe-eval'` (React's development
// build and Fast Refresh). Extra origins come from `OM_CSP_*_ORIGINS` at build and run time. The local patch of S8.4
// (#463, production CSP without `'unsafe-eval'`) is upstream now; `src/instrumentation-client.ts` still turns off zod's
// eval probe in the browser.
function contentSecurityPolicyFor({ allowLoopbackFraming, extraFrameAncestorOrigins }: SecurityHeadersOptions): string {
  return createContentSecurityPolicy({
    env: process.env,
    ...stripeContentSecurityPolicy,
    connectOrigins: [...stripeContentSecurityPolicy.connectOrigins, ...resolveDocumentsCollaborationCspOrigins()],
    frameAncestorOrigins: [
      ...(allowLoopbackFraming ? devServerLoopbackFrameAncestorOrigins : []),
      ...extraFrameAncestorOrigins,
    ],
  })
}

type SecurityHeadersOptions = {
  allowLoopbackFraming: boolean
  extraFrameAncestorOrigins: readonly string[]
}

// Open Mercato 0.11.0: file-serving routes set their own restrictive CSP (sandbox) in the route handler, but the
// Next.js config layer replaces a CSP set by a handler, so it is re-declared here. Add every new route that streams
// stored or user/agent-authored bytes to this list (or, for a Vereino route, its own block below).
const SANDBOXED_FILE_CONTENT_SECURITY_POLICY = "default-src 'none'; sandbox"
const SANDBOXED_FILE_ROUTE_SOURCES = [
  '/api/attachments/file/:path*',
  '/api/agent_orchestrator/artifacts/file/:path*',
  '/api/branding_profiles/logo/:path*',
  '/api/documents/:documentId/attachments/:attachmentId',
  '/api/forms/submissions/:submissionId/attachments/:attachmentId',
  '/api/forms/public/submissions/:submissionId/attachments/:attachmentId',
  '/api/forms/public/submissions/:submissionId/pdf',
  '/api/staff/portal/support-tickets/:ticketId/attachments',
  '/api/warranty_claims/portal/attachments',
  '/api/storage-providers/s3/download',
]

// S8.4 headers added on top of the scaffold's. HSTS only in production: a browser ignores it over plain HTTP, but a
// development server behind local HTTPS would pin `localhost` for two years. `preload` waits for the production domain
// (club research D-012).
const strictTransportSecurity = 'max-age=63072000; includeSubDomains'
const permissionsPolicy = 'camera=(), microphone=(), geolocation=(), browsing-topics=()'

// S8.4: authenticated responses are not cacheable. Dynamic pages already get Next.js's `private, no-store`; API
// responses get no `Cache-Control` from the platform (spike #448, item 12). A request that carries a session cookie,
// a bearer token or an API key is authenticated; the sessionless public JSON routes (`public, s-maxage=60`) keep
// their shared caching for anonymous visitors.
const AUTHENTICATED_REQUEST_MARKERS = [
  { type: 'cookie', key: 'auth_token' },
  { type: 'cookie', key: 'session_token' },
  { type: 'header', key: 'authorization' },
  { type: 'header', key: 'x-api-key' },
] as const

// S8.9 (#744): `src/proxy.ts` runs on `/api` for the cross-site check, and Next.js buffers the body of every proxied
// request and silently truncates it at `proxyClientMaxBodySize` (default 10 MB): a larger upload reached its route cut
// short and was answered `400 Invalid multipart/form-data`. The proxy reads headers only, so the cap is the largest
// body the API accepts: the platform attachment limit (`OM_ATTACHMENT_MAX_UPLOAD_MB`, default 25 MB) plus its 1 MB
// multipart allowance, as `resolveAttachmentMultipartMaxBytes` of `@open-mercato/core` attachments computes it. Every
// Vereino upload limit is lower (10 MB at most).
const ATTACHMENT_MAX_UPLOAD_MB_DEFAULT = 25
const MULTIPART_OVERHEAD_BYTES = 1024 * 1024
const attachmentMaxUploadMb = Number(
  process.env.OM_ATTACHMENT_MAX_UPLOAD_MB ?? process.env.OPENMERCATO_ATTACHMENT_MAX_UPLOAD_MB,
)
const proxyClientMaxBodySize =
  Math.floor(
    (Number.isFinite(attachmentMaxUploadMb) && attachmentMaxUploadMb > 0
      ? attachmentMaxUploadMb
      : ATTACHMENT_MAX_UPLOAD_MB_DEFAULT) *
      1024 *
      1024,
  ) + MULTIPART_OVERHEAD_BYTES

// Every path but `/embed` and the paths below it (`isEmbedPath` of `@vereino/core`); `/embedded` still matches.
const FRAME_OPTIONS_SOURCE = '/:path((?!embed(?:/|$)).*)'

const nextConfig: NextConfig & { agentRules?: boolean } = {
  distDir: '.mercato/next',
  // No `X-Powered-By: Next.js`: the header only tells a visitor which framework answers.
  poweredByHeader: false,
  // Mirror apps/mercato: scaffolded apps ship their own AGENTS.md/CLAUDE.md
  // from the template, so let Next 16.3+ leave them alone rather than
  // appending its managed agent-rules block on every `next dev`.
  agentRules: false,
  // Open Mercato 0.11.0 scaffold: its `yarn ci` sets OM_SKIP_NEXT_BUILD_TYPECHECK=1 for the build step only (the
  // typecheck ran before). Vereino's gate does not set it, so a plain `yarn build` still type-checks.
  typescript: { ignoreBuildErrors: isCiGateBuild },
  experimental: {
    serverMinification: false,
    turbopackMinify: false,
    // Mirror apps/mercato: treat these barrel-heavy packages as having
    // modularized exports so only the named exports actually used are
    // evaluated. Keeps scaffolded apps on the same client-bundle baseline.
    //   - lucide-react: icons used across the default backend components.
    //   - recharts: pairs with the next/dynamic chart split in @open-mercato/ui.
    //   - date-fns: already deep-imported; listed here as defense-in-depth.
    optimizePackageImports: ['lucide-react', 'recharts', 'date-fns'],
    proxyClientMaxBodySize,
    // Writing Turbopack's build cache keeps the compiler's memory alive through static generation (0.11.0 scaffold).
    ...(isCiGateBuild ? { turbopackFileSystemCacheForBuild: false } : {}),
    ...(isDevelopment
      ? {
          preloadEntriesOnStart: false,
        }
      : {}),
  },
  allowedDevOrigins: allowedDevOrigins.length > 0 ? allowedDevOrigins : undefined,
  turbopack: {
    resolveAlias: nodeProtocolResolveAlias,
  },
  webpack: (config, { isServer, webpack }) => {
    if (isServer) {
      config.plugins.push(
        new webpack.NormalModuleReplacementPlugin(/^node:/, (resource: { request: string }) => {
          resource.request = resource.request.replace(/^node:/, '')
        }),
      )
    }
    return config
  },
  // Transpile @open-mercato packages that have TypeScript in src/
  // Note: @open-mercato/shared is excluded as it has pre-built dist/ files
  transpilePackages: [
    '@vereino/core',
    '@vereino/db',
    '@vereino/ui',
    '@open-mercato/core',
    '@open-mercato/ui',
    '@open-mercato/events',
    '@open-mercato/cache',
    '@open-mercato/queue',
    '@open-mercato/search',
    '@open-mercato/content',
    '@open-mercato/onboarding',
    '@open-mercato/ai-assistant',
    // Local patch (enterprise package spec DD-E03, #713): the overlaid private package, only in an Enterprise build.
    // enterprise-switch:start
    ...(parseBooleanWithDefault(process.env.NEXT_PUBLIC_VEREINO_ENTERPRISE, false) ? ['@vereino/enterprise'] : []),
    // enterprise-switch:end
  ],
  serverExternalPackages: [
    'esbuild',
    '@esbuild/darwin-arm64',
    '@open-mercato/cli',
    'puppeteer-core',
    'jszip',
    'yjs',
    'pdfjs-dist',
    // Telemetry: the OTEL SDK + instrumentations must run as real Node modules,
    // not be bundled — the auto-instrumentations (pg/undici) monkey-patch the
    // underlying drivers at runtime. The full list is owned by
    // @open-mercato/telemetry so it can never drift into a partial (silently
    // "emits nothing") copy.
    ...telemetryServerExternalPackages,
    ...openMercatoServerExternalPackages,
  ],
  // Mirror server-only env vars that client components must observe. Keep this
  // list minimal — anything added here is inlined into the client bundle.
  env: {
    OM_SEARCH_MIN_LEN: process.env.OM_SEARCH_MIN_LEN,
    OM_DEV_SERVER_LOOPBACK_FRAMING: '',
  },
  async headers() {
    return buildSecurityHeaders({
      allowLoopbackFraming: false,
      extraFrameAncestorOrigins: resolveGuidedTourFrameAncestors(process.env),
    })
  },
}

function buildSecurityHeaders(options: SecurityHeadersOptions) {
    const originHeaderName = (process.env.CUSTOMER_DOMAIN_ORIGIN_HEADER ?? 'X-Open-Mercato-Origin').trim()
    // Loopback framing (dev server) and the 0.11.0 guided tour origins (`OM_GUIDED_TOUR_*`) may frame every page.
    const frameableEverywhere = options.allowLoopbackFraming || options.extraFrameAncestorOrigins.length > 0
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: contentSecurityPolicyFor(options) },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Permissions-Policy', value: permissionsPolicy },
          ...(isDevelopment ? [] : [{ key: 'Strict-Transport-Security', value: strictTransportSecurity }]),
        ],
      },
      // Per-route framing seam (#1895): every path but the embeddable namespace `/embed` (`isEmbedPath` of
      // `@vereino/core`) answers `SAMEORIGIN`. There `src/proxy.ts` decides per request: `SAMEORIGIN`, or no header and
      // `frame-ancestors` listing the origins the declaring module allowed. The proxy cannot remove a header set here,
      // so the namespace is left out of this rule; the proxy sends `SAMEORIGIN` on every page it answers.
      ...(frameableEverywhere
        ? []
        : [{ source: FRAME_OPTIONS_SOURCE, headers: [{ key: 'X-Frame-Options', value: 'SAMEORIGIN' }] }]),
      ...AUTHENTICATED_REQUEST_MARKERS.map((marker) => ({
        source: '/api/:path*',
        has: [marker],
        headers: [{ key: 'Cache-Control', value: 'private, no-store' }],
      })),
      ...SANDBOXED_FILE_ROUTE_SOURCES.map((source) => ({
        source,
        headers: [
          { key: 'Content-Security-Policy', value: SANDBOXED_FILE_CONTENT_SECURITY_POLICY },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        ],
      })),
      {
        // The files of a training outline (training outline attachments spec DD-OA09, #1732): a PDF opens inline in the
        // browser's viewer, so no script or form inside it may run with the app's origin. Set here, because these
        // config headers override a header the route handler sets.
        source: '/api/training/outlines/:id/files/:attachmentId',
        headers: [
          { key: 'Content-Security-Policy', value: "default-src 'none'; sandbox" },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
        ],
      },
      {
        // The personal declaration link page (`activities`, REQ-017, #192): the raw token is in the address, so no
        // request from the page (a link, an image, a script) may carry it on as a referrer.
        source: '/club/d/:token*',
        headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
      },
      {
        // Its API (`GET`, `POST /api/activities/declaration-links/{token}`): set here, because these config headers
        // override a header the route handler sets.
        source: '/api/activities/declaration-links/:token',
        headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
      },
      {
        // The personal calendar feed (`activities`, calendar subscription feed spec *API*; #1827) carries its token in
        // the path; the route sends `no-store` and `noindex` itself.
        source: '/api/activities/calendar-feeds/:token',
        headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
      },
      {
        // The guardian's personal invitation link page (`people`, Q-IL05, #868) carries the raw token, valid for
        // 7 days, in its path: no request from the page may carry it on as a referrer, and no cache may keep the
        // page (#1064). Its start route sends `no-store` itself.
        source: '/club/i/:token*',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Cache-Control', value: 'no-store' },
        ],
      },
      {
        // The account link and club switch page (`account_links`, guardian account spec DD-GA05, *Security*; #1139)
        // carries a single-use handoff code in its path: no request from the page may carry it on as a referrer, and
        // no cache may keep the page.
        source: '/club/link/:code*',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Cache-Control', value: 'no-store' },
        ],
      },
      {
        // The request confirmation page carries the e-mailed token in its path: no browser may send it on as a
        // referrer, and no cache may keep the page (facilities spec DD-44, #125).
        source: '/p/:clubSlug/requests/verify/:token',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Cache-Control', value: 'no-store' },
        ],
      },
      {
        // The renter's cancellation page carries the e-mailed token in its path, like the request confirmation
        // (facilities parity spec REQ-R17, DD-R13; #286).
        source: '/p/:clubSlug/rentals/cancel/:token',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Cache-Control', value: 'no-store' },
        ],
      },
      {
        // The service worker of the installed app (D-045, #873): a browser checks it for a new version on every visit.
        source: '/sw.js',
        headers: [{ key: 'Cache-Control', value: 'no-cache' }],
      },
      {
        // The application confirmation and status pages carry the e-mailed token in their path, like the request
        // confirmation (section sign-up form spec P-J3, P-J4, DD-J06, DD-J07; #799).
        source: '/p/:clubSlug/applications/:page(confirm|status)/:token',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Cache-Control', value: 'no-store' },
        ],
      },
      {
        // The open event entry confirmation and status pages carry the e-mailed token in their path too (open
        // tournaments spec P-OE3, P-OE4, DD-OE07; #1112).
        source: '/p/:clubSlug/entries/:page(confirm|status)/:token',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Cache-Control', value: 'no-store' },
        ],
      },
      {
        // Marker header consumed by the custom-domain DNS reverse-resolve check
        // (see SPEC 2026-04-08-portal-custom-domain-routing). Lets the verifier
        // tell "request reached our origin" from "request was answered by an
        // unrelated host that proxied it through Cloudflare/Fastly".
        source: '/_next/health',
        headers: [{ key: originHeaderName, value: '1' }],
      },
    ]
}

// The Next.js phase, not NODE_ENV, decides the frame policy: `mercato server dev`
// runs `next dev` with NODE_ENV=production, and `next build` writes these headers
// into the routes manifest that `next start` serves. Only the development server
// lets local tools on another loopback port (for example the Cezar cockpit's
// Preview panel) frame the app. The phase-inlined OM_DEV_SERVER_LOOPBACK_FRAMING
// flag hands the same decision to src/proxy.ts, which re-emits the page CSP with
// a per-request nonce.
export default function resolveNextConfig(phase: string): typeof nextConfig {
  if (phase !== PHASE_DEVELOPMENT_SERVER) return nextConfig
  return {
    ...nextConfig,
    env: { ...nextConfig.env, OM_DEV_SERVER_LOOPBACK_FRAMING: '1' },
    headers: async () =>
      buildSecurityHeaders({
        allowLoopbackFraming: true,
        extraFrameAncestorOrigins: resolveGuidedTourFrameAncestors(process.env),
      }),
  }
}
