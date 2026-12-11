// `POST /api/auth/reset`: the platform password-reset request, with two Vereino local patches.
//
// #738: Vereino's per-account limit — 3 requests per hour for one address from any number of clients (S8.6
// personal-link request); the platform counts per client and per client and address only.
//
// #1384 (many clubs spec, *Same e-mail in two clubs*; owner default on the issue, 2026-12-10): one e-mail may hold an
// account in several clubs, and the platform handler resets whichever of them the database returns first. This
// handler keeps the platform's limits, validation, link origin and uniform `{ ok: true }` answer, and narrows the reset
// to the club the request is for: the host's club on a club address, else the optional form field `tenantId`, else the
// sign-in page's remembered tenant (`om_login_tenant`). Without one, or when that club holds no account for the
// address, every account of the address gets its own e-mail naming its club (`foundation/services/password-reset.ts`).
// The platform contract only gains the optional `tenantId` field. Upstream: the tenant-aware request belongs in
// `@open-mercato/core` `AuthService.requestPasswordReset`; drop this patch once it lands there.
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requestPasswordResetSchema } from '@open-mercato/core/modules/auth/data/validators'
import { checkAuthRateLimit } from '@open-mercato/core/modules/auth/lib/rateLimitCheck'
import { openApi as platformOpenApi } from '@open-mercato/core/modules/auth/api/reset'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { readEndpointRateLimitConfig } from '@open-mercato/shared/lib/ratelimit/config'
import { mapSecurityEmailUrlError, toSecurityEmailUrl } from '@open-mercato/shared/lib/url'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { bootstrap } from '@/bootstrap-api'
import { PASSWORD_RESET_EMAIL_LIMIT, withAccountEmailLimit } from '@/modules/foundation'
import { LOGIN_TENANT_COOKIE, cookieValue, resetTenantHint } from '@/modules/foundation/lib/password-reset'
import { requestClubPasswordReset } from '@/modules/foundation/services/password-reset'
import { requestHost } from '@/modules/club_core/lib/club-host'
import type { ClubCorePublicSite } from '@/modules/club_core/services/public-site'

export { metadata } from '@open-mercato/core/modules/auth/api/reset'

bootstrap()

const logger = createLogger('auth').child({ component: 'vereino-reset' })

// The platform handler's two limits, with its defaults and environment overrides (`RESET`, `RESET_IP`).
const resetRateLimitConfig = readEndpointRateLimitConfig('RESET', {
  points: 3,
  duration: 60,
  blockDuration: 60,
  keyPrefix: 'reset',
})
const resetIpRateLimitConfig = readEndpointRateLimitConfig('RESET_IP', {
  points: 10,
  duration: 60,
  blockDuration: 60,
  keyPrefix: 'reset-ip',
})

/**
 * The tenant of the club whose address the request came to (many clubs spec phase 3), through the approved public slug
 * lookup (D-024/D-026, `clubCorePublicSite.clubForHost`); null on any other host or when the lookup fails.
 */
async function hostClubTenant(req: Request, container: AwaitedContainer): Promise<string | null> {
  const host = requestHost(req.headers.get('host'), process.env)
  if (host.kind !== 'club' || !container.hasRegistration('clubCorePublicSite')) return null
  try {
    return (await container.resolve<ClubCorePublicSite>('clubCorePublicSite').clubForHost(host.slug))?.tenantId ?? null
  } catch (error: unknown) {
    logger.warn('The club of the request host could not be read', {
      errorName: error instanceof Error ? error.name : typeof error,
    })
    return null
  }
}

type AwaitedContainer = Awaited<ReturnType<typeof createRequestContainer>>

async function resetRequest(req: Request): Promise<Response> {
  const form = await req.formData()
  const email = String(form.get('email') ?? '')
  const { error: rateLimitError } = await checkAuthRateLimit({
    req,
    ipConfig: resetIpRateLimitConfig,
    compoundConfig: resetRateLimitConfig,
    compoundIdentifier: email,
    isolateByIdentifierWithoutTrustedIp: true,
  })
  if (rateLimitError) return rateLimitError
  const parsed = requestPasswordResetSchema.safeParse({ email })
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Validation failed', fieldErrors: parsed.error.flatten().fieldErrors },
      { status: 422 },
    )
  }
  let urlTemplate: string
  try {
    urlTemplate = toSecurityEmailUrl(req, '/reset/__token__')
  } catch (error) {
    const mapped = mapSecurityEmailUrlError(error, {
      scope: 'auth.reset',
      configMessage: 'Password reset is not configured',
    })
    if (mapped) return NextResponse.json(mapped.body, { status: mapped.status })
    throw error
  }
  const container = await createRequestContainer()
  const tenantId = resetTenantHint({
    host: await hostClubTenant(req, container),
    form: form.get('tenantId'),
    cookie: cookieValue(req.headers.get('cookie'), LOGIN_TENANT_COOKIE),
  })
  await requestClubPasswordReset(container, { email: parsed.data.email, tenantId, urlTemplate })
  return NextResponse.json({ ok: true })
}

export function POST(request: Request): Promise<Response> {
  return withAccountEmailLimit(request, PASSWORD_RESET_EMAIL_LIMIT, resetRequest)
}

const platformPost = platformOpenApi.methods.POST!

export const openApi: OpenApiRouteDoc = {
  ...platformOpenApi,
  methods: {
    POST: {
      ...platformPost,
      description:
        'Requests a password reset email. The reset reaches the account of the club the request is for (the club of the host, else the optional `tenantId`, else the remembered sign-in tenant); without one, every account of the address gets its own email naming its club. The endpoint always returns `ok: true` to avoid leaking account existence.',
      requestBody: {
        contentType: 'application/x-www-form-urlencoded',
        schema: z.object({
          email: z.string().email(),
          tenantId: z.string().uuid().optional().describe('The club (tenant) the reset is for; a hint, never authorization.'),
        }),
      },
    },
  },
}
