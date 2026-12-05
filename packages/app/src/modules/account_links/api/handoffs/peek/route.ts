// `GET /api/account_links/handoffs/peek?code=` — the "Continue as …" page (guardian account spec DD-GA05, BR-GA6;
// #1139). Sessionless; the code is found by the one system-scope lookup of the handoff hashes and accepted only on its
// host club's address (another address answers 404 like an unknown code). Spends nothing, so a link preview is
// harmless. Answers the purpose, the first name of the account the code signs in as and the club's name; 410 for an
// expired or used code. Rate-limited per client IP and per code. Never cached.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { getAuthFromRequest } from '@open-mercato/shared/lib/auth/server'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { enforceSessionlessLimits, errorResponse, tokenLimit } from '@/modules/foundation'
import { clubOfRequest } from '../../../services/clubs'
import { peekHandoff } from '../../../services/links'
import { accountLinksErrors } from '../../errors'
import { assertEnabled, errorSchema, noStore } from '../../shared'

export const metadata = {
  GET: { requireAuth: false, rateLimit: { points: 30, duration: 60, keyPrefix: 'account_links_peek' } },
}

const querySchema = z.object({ code: z.string().min(1).max(200) })

const peekSchema = z.object({
  purpose: z.enum(['link-request', 'link', 'switch', 'merge']),
  firstName: z.string().nullable(),
  clubName: z.string(),
  clubShortName: z.string(),
  hostClubName: z.string().describe('The club whose address the page runs at'),
  otherClubName: z
    .string()
    .nullable()
    .describe('The club a `link` or `switch` comes from; null for a `link-request` or `merge`'),
  signedIn: z.boolean().describe('Whether the request carries a session of the host club'),
})

export async function GET(request: Request): Promise<Response> {
  try {
    await assertEnabled()
    const code = new URL(request.url).searchParams.get('code') ?? ''
    if (!querySchema.safeParse({ code }).success) return await accountLinksErrors.throw('handoff_not_found')
    const limited = await enforceSessionlessLimits(request, [tokenLimit('account_links_peek_code', code, 'read')])
    if (limited) return noStore(limited)
    const container = await createRequestContainer()
    const host = await clubOfRequest(container, request)
    if (!host) return await accountLinksErrors.throw('handoff_not_found')
    const peek = await peekHandoff(container, host, code)
    // Read-only: whether the page may say "sign in to {host} first" (QA of #1146); nothing is looked up.
    const auth = await getAuthFromRequest(request)
    const signedIn = Boolean(auth?.sub && auth.tenantId === host.tenantId && auth.orgId === host.organizationId)
    return noStore(Response.json({ ...peek, signedIn }))
  } catch (error: unknown) {
    return noStore(errorResponse(error, 'account_links.handoffs.peek'))
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Account links',
  summary: 'Read a link or switch code without spending it',
  methods: {
    GET: {
      summary: 'Read a link or switch code without spending it',
      description:
        'Sessionless, on the address of the code’s club. What the confirmation page shows: the purpose, the first name of the account it signs in as and the club’s name. Spends nothing.',
      query: querySchema,
      responses: [{ status: 200, description: 'The code’s purpose and display data', schema: peekSchema }],
      errors: [
        {
          status: 404,
          description: '`handoff_not_found` (unknown, or another club’s address) or `account_links_off`',
          schema: errorSchema,
        },
        { status: 410, description: '`handoff_expired` — expired or used', schema: errorSchema },
        { status: 429, description: 'Too many requests', schema: z.object({ error: z.string() }) },
      ],
    },
  },
}
