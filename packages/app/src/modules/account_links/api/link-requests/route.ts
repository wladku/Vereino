// `POST /api/account_links/link-requests` — "I already have an account in another Vereino club" on the invited club's
// invitation page `/club/i/[token]` (guardian account spec J-GA01 step 3, DD-GA09; #1139). Sessionless; the host must
// be the invitation's club. The invitation is found by the Q-IL05 lookup and the typed address by the D-024 slug lookup
// (new callers approved as Q-GA01). Answers 201 with the link page on the other club's address, carrying a
// `link-request` code; an unknown or invalid invitation and an unknown address answer the same 404
// `link_request_invalid`, so the route tells no one which clubs or invitations exist. Rate-limited per client IP and
// per invitation. Never cached. `GET` answers only whether linking is on, for the invitation page's action.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { enforceSessionlessLimits, errorResponse, tokenLimit } from '@/modules/foundation'
import { accountLinksEnabled } from '../../lib/rules'
import { clubOfRequest } from '../../services/clubs'
import { createLinkRequest } from '../../services/links'
import { accountLinksErrors } from '../errors'
import { addressSchema, assertEnabled, errorSchema, jsonBody, noStore } from '../shared'

export const metadata = {
  GET: { requireAuth: false },
  POST: { requireAuth: false, rateLimit: { points: 10, duration: 60, keyPrefix: 'account_links_link_request' } },
}

const bodySchema = z.object({
  invitationToken: z.string().min(1).max(200),
  originSlug: z.string().min(1).max(300).describe('The address of the person’s other club: its slug or host'),
})

/**
 * Whether linking is offered at all (the module's switch), for the invitation page's "I already have an account"
 * action, which hides itself while it is off. Names no club and reads nothing.
 */
export function GET(): Response {
  return noStore(Response.json({ enabled: accountLinksEnabled(process.env) }))
}

export async function POST(request: Request): Promise<Response> {
  try {
    await assertEnabled()
    const parsed = bodySchema.safeParse(await jsonBody(request))
    if (!parsed.success) return await accountLinksErrors.throw('link_request_invalid')
    const limited = await enforceSessionlessLimits(request, [
      tokenLimit('account_links_link_request_token', parsed.data.invitationToken, 'write'),
    ])
    if (limited) return noStore(limited)
    const container = await createRequestContainer()
    const host = await clubOfRequest(container, request)
    const created = host
      ? await createLinkRequest(container, host, {
          invitationToken: parsed.data.invitationToken,
          originAddress: parsed.data.originSlug,
        })
      : null
    if (!created) return await accountLinksErrors.throw('link_request_invalid')
    return noStore(Response.json(created, { status: 201 }))
  } catch (error: unknown) {
    return noStore(errorResponse(error, 'account_links.link_requests.create'))
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Account links',
  summary: 'Start linking an invitation to an account in another club',
  methods: {
    GET: {
      summary: 'Whether linking is offered',
      description: 'Sessionless. Whether account links are on; the invitation page hides its link action otherwise.',
      responses: [{ status: 200, description: 'The switch', schema: z.object({ enabled: z.boolean() }) }],
    },
    POST: {
      summary: 'Start linking an invitation to an account in another club',
      description:
        'Sessionless, on the address of the club whose personal invitation the person holds. Records a short-lived link request for the club the person typed and answers its link page there. An unknown or invalid invitation and an unknown club address answer the same 404. Rate-limited per client IP and per invitation (429).',
      requestBody: { contentType: 'application/json', schema: bodySchema },
      responses: [{ status: 201, description: 'The link page on the other club’s address', schema: addressSchema }],
      errors: [
        { status: 404, description: '`link_request_invalid` or `account_links_off`', schema: errorSchema },
        { status: 429, description: 'Too many requests', schema: z.object({ error: z.string() }) },
      ],
    },
  },
}
