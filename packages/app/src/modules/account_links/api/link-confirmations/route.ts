// `POST /api/account_links/link-confirmations` — "Link" on the person's first club (guardian account spec J-GA01 step
// 5, BR-GA5, BR-GA1, BR-GA2; #1139). Signed in on that club's own address with `account_links.use`; the body names the
// `link-request` code of the invited club, found by the one system-scope lookup of the handoff hashes and accepted only
// when its host is the session's club. Answers 201 with the invited club's page and a single-use `link` code bound to
// the signed-in user. 403 `email_mismatch` when the invitation is for another e-mail address (nothing written), 404 or
// 410 for a code, 409 when the club or the account is already linked.
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { clubOfRequest } from '../../services/clubs'
import { confirmLink } from '../../services/links'
import { accountLinksErrors } from '../errors'
import { addressSchema, assertEnabled, codeSchema, errorSchema, jsonBody, noStore } from '../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['account_links.use'] },
}

export async function POST(request: Request): Promise<Response> {
  try {
    await assertEnabled()
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx?.auth?.sub || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const host = await clubOfRequest(ctx.container, request)
    if (!host || host.tenantId !== scope.tenantId || host.organizationId !== scope.organizationId) {
      return await accountLinksErrors.throw('handoff_not_found')
    }
    const parsed = codeSchema.safeParse(await jsonBody(request))
    if (!parsed.success) return await accountLinksErrors.throw('handoff_not_found')
    const confirmed = await confirmLink(ctx.container, scope, ctx.auth.sub, parsed.data.code)
    return noStore(Response.json(confirmed, { status: 201 }))
  } catch (error: unknown) {
    return noStore(errorResponse(error, 'account_links.link_confirmations.create'))
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Account links',
  summary: 'Confirm linking another club’s invitation to the own account',
  methods: {
    POST: {
      summary: 'Confirm linking another club’s invitation to the own account',
      description:
        'On the address of the signed-in user’s own club. Checks that the other club’s invitation is for the same e-mail address and that neither account is linked to that club already, then answers the other club’s page with a single-use code valid for 60 seconds.',
      requestBody: { contentType: 'application/json', schema: codeSchema },
      responses: [{ status: 201, description: 'The page on the invited club’s address', schema: addressSchema }],
      errors: [
        { status: 401, description: 'Not signed in', schema: errorSchema },
        {
          status: 403,
          description:
            '`email_mismatch` — the invitation is for another e-mail address; `club_read_only` — a club of the link is read-only (its pilot lapsed)',
          schema: errorSchema,
        },
        { status: 404, description: '`handoff_not_found` or `account_links_off`', schema: errorSchema },
        { status: 409, description: '`already_linked`, `club_already_linked`', schema: errorSchema },
        { status: 410, description: '`handoff_expired` — the request or the invitation expired', schema: errorSchema },
      ],
    },
  },
}
