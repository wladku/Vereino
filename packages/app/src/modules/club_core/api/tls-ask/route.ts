// `GET /api/club_core/tls-ask?domain=<host>` — the TLS gate of a host of Vereino's own (VPS spec DD-H04, DD-H05, BR-H1,
// A-H12; E33-S02 #944). Caddy asks it before it obtains a certificate on demand: 200 for the instance hosts (`APP_URL`,
// the bare club domain, `www.`) and the address of a live club, 404 for anything else, 429 over the issuance limit of
// 10 new hosts per hour and 40 per rolling 7 days (a host approved once is approved again without counting), 503 when
// the club lookup or the limiter fails (Caddy treats every answer but 200 as no).
//
// No session. Only a request with the header `X-Vereino-Tls-Ask` equal to `VEREINO_TLS_ASK_SECRET` is answered; without
// it, with a wrong one, or while the secret is unset, every host answers 404 (fail closed). Only Caddy's internal
// `:8081` site sets that header; the public site answers 404 for this path and strips the header from client requests.
// The club lookup is the D-024/D-026 public-slug lookup through `clubCorePublicSite.isKnownHost` (its caller approved
// as Q-H05, AGENTS.md); nothing but a yes or no leaves the route. Every answer has an empty body and `no-store`.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { sessionlessRateLimiter } from '@/modules/foundation'
import { CLUB_CORE_PUBLIC_SITE } from '../../di'
import {
  TLS_APPROVED_HOST,
  TLS_ASK_HEADER,
  TLS_HOUR_WINDOW,
  TLS_LIMITED_SIGNAL,
  issuanceDayWindows,
  issuanceDecision,
  tlsAskSecretMatches,
  tlsAskTarget,
} from '../../lib/tls-ask'
import type { ClubCorePublicSite } from '../../services/public-site'

const logger = createLogger('club_core').child({ component: 'tls-ask' })

export const metadata = {
  GET: { requireAuth: false },
}

function answer(status: 200 | 404 | 429 | 503, headers: Record<string, string> = {}): Response {
  return new Response(null, { status, headers: { 'Cache-Control': 'no-store', ...headers } })
}

/** Approves `host` within the issuance limit: 200 when it was approved before or the limit allows one more. */
async function approve(request: Request, host: string): Promise<Response> {
  const limiter = await sessionlessRateLimiter(request)
  if (!limiter) return answer(503)
  const seen = await limiter.get(host, TLS_APPROVED_HOST)
  if (seen && seen.consumedPoints > 0) return answer(200)
  const now = new Date()
  const days = issuanceDayWindows(now)
  const [hour, ...dayCounts] = await Promise.all([
    limiter.get(TLS_HOUR_WINDOW.key, TLS_HOUR_WINDOW.config),
    ...days.map((day) => limiter.get(day.key, day.config)),
  ])
  const decision = issuanceDecision({
    hourCount: hour?.consumedPoints ?? 0,
    hourMsBeforeNext: hour?.msBeforeNext ?? 0,
    dayCounts: dayCounts.map((day) => day?.consumedPoints ?? 0),
    now,
  })
  if (!decision.allowed) {
    logger.warn('A new host was refused a certificate over the issuance limit', {
      signal: TLS_LIMITED_SIGNAL,
      window: decision.window,
    })
    return answer(429, { 'Retry-After': String(decision.retryAfter) })
  }
  await limiter.consume(TLS_HOUR_WINDOW.key, TLS_HOUR_WINDOW.config)
  await limiter.consume(days[0].key, days[0].config)
  await limiter.consume(host, TLS_APPROVED_HOST)
  return answer(200)
}

export async function GET(request: Request): Promise<Response> {
  if (!tlsAskSecretMatches(request.headers.get(TLS_ASK_HEADER), process.env)) return answer(404)
  const domain = new URL(request.url).searchParams.get('domain')
  const target = tlsAskTarget(domain, process.env)
  if (target.kind === 'refused') return answer(404)
  try {
    if (target.kind === 'club') {
      const container = await createRequestContainer()
      const site = container.resolve<ClubCorePublicSite>(CLUB_CORE_PUBLIC_SITE)
      if (!(await site.isKnownHost(target.slug))) return answer(404)
    }
    return await approve(request, String(domain).trim().toLowerCase())
  } catch (error: unknown) {
    logger.warn('The TLS gate could not decide; answered 503', {
      errorName: error instanceof Error ? error.name : typeof error,
    })
    return answer(503)
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Club core',
  summary: 'TLS gate for on-demand certificates',
  methods: {
    GET: {
      summary: 'Ask whether a host may get a certificate',
      description:
        "Internal: called by Caddy's internal site only, with the header `X-Vereino-Tls-Ask` equal to `VEREINO_TLS_ASK_SECRET` (without it, with a wrong one or while the secret is unset every host answers 404). 200 for the instance hosts (`APP_URL`, the bare club domain, `www.`) and a live club's `<slug>.<club domain>`; 404 for anything else. At most 10 new hosts per hour and 40 per rolling 7 days are approved (a host approved before is approved again without counting); over it 429 with `Retry-After`. Every answer has an empty body.",
      query: z.object({
        domain: z.string().max(253).describe('The host name Caddy wants a certificate for, without a port'),
      }),
      responses: [{ status: 200, description: 'The host is one of the instance’s own' }],
      errors: [
        { status: 404, description: 'Unknown or malformed host, or a missing or wrong secret header' },
        { status: 429, description: 'Over the issuance limit; see `Retry-After`' },
        { status: 503, description: 'The club lookup or the rate limiter failed' },
      ],
    },
  },
}
