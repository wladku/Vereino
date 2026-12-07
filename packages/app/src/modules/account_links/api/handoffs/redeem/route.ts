// `POST /api/account_links/handoffs/redeem` — "Continue as …" (guardian account spec DD-GA04, DD-GA05, BR-GA6, BR-GA7;
// #1139). Sessionless; the code is found by the one system-scope lookup of the handoff hashes and accepted only on its
// host club's address. A `link` code activates the invited account with the person's own password and writes the
// links; a `switch` code needs a membership still in the same account. Both answer like a password sign-in on this
// club's address: 200 with the session cookies and `redirect`, or the second-factor gate's `pending` answer when any
// linked club requires the second factor. 404 for an unknown code or another club's address, 410 for an expired or
// used one. Rate-limited per client IP and per code. Never cached.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { enforceSessionlessLimits, errorResponse, tokenLimit } from '@/modules/foundation'
import { clubOfRequest } from '../../../services/clubs'
import { redeemHandoff } from '../../../services/redeem'
import { accountLinksErrors } from '../../errors'
import { assertEnabled, codeSchema, errorSchema, jsonBody, noStore } from '../../shared'

export const metadata = {
  POST: { requireAuth: false, rateLimit: { points: 10, duration: 60, keyPrefix: 'account_links_redeem' } },
}

const signedInSchema = z.object({
  ok: z.boolean(),
  token: z.string(),
  redirect: z.string().describe('Where to go next: the club page, or the second-factor page'),
  secondFactor: z
    .object({ method: z.string(), expiresAt: z.string(), emailHint: z.string() })
    .optional()
    .describe('Present when the second factor is required'),
})

export async function POST(request: Request): Promise<Response> {
  try {
    await assertEnabled()
    // The second-factor gate reads the request itself: it gets an unread copy.
    const gateRequest = request.clone()
    const parsed = codeSchema.safeParse(await jsonBody(request))
    if (!parsed.success) return await accountLinksErrors.throw('handoff_not_found')
    const limited = await enforceSessionlessLimits(request, [
      tokenLimit('account_links_redeem_code', parsed.data.code, 'write'),
    ])
    if (limited) return noStore(limited)
    const container = await createRequestContainer()
    const host = await clubOfRequest(container, request)
    if (!host) return await accountLinksErrors.throw('handoff_not_found')
    return noStore(await redeemHandoff(container, host, parsed.data.code, gateRequest))
  } catch (error: unknown) {
    return noStore(errorResponse(error, 'account_links.handoffs.redeem'))
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Account links',
  summary: 'Redeem a link or switch code and sign in',
  methods: {
    POST: {
      summary: 'Redeem a link or switch code and sign in',
      description:
        'Sessionless, on the address of the code’s club, after the person confirmed. Spends the code and signs the person in as this club’s own account, with the second factor when any of the person’s linked clubs requires it.',
      requestBody: { contentType: 'application/json', schema: codeSchema },
      responses: [{ status: 200, description: 'Signed in, or the second factor is pending', schema: signedInSchema }],
      errors: [
        {
          status: 403,
          description: '`email_mismatch`, `club_read_only` (a club of the link is read-only)',
          schema: errorSchema,
        },
        { status: 404, description: '`handoff_not_found` or `account_links_off`', schema: errorSchema },
        { status: 409, description: '`already_linked`, `club_already_linked`, `conflict`', schema: errorSchema },
        { status: 410, description: '`handoff_expired` — expired or used', schema: errorSchema },
        { status: 429, description: 'Too many requests', schema: z.object({ error: z.string() }) },
      ],
    },
  },
}
