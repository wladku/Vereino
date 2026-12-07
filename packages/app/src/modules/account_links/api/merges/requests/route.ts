// `POST /api/account_links/merges/requests` — open a merge request (guardian account spec J-GA05 steps 2–3, DD-GA10;
// phase 4, #1142). Signed in with `account_links.use` on the receiving club's address; the body carries the `merge`
// code, found by the one system-scope lookup of the handoff hashes and accepted only on its host club's address. Spends
// the code, opens the request for the session user in this club's scope and sends a six-digit code to each account's
// own address. Refused before anything is spent: 409 `already_linked` / `club_already_linked`, 429 `merge_locked`.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { openMergeRequest } from '../../../services/merges'
import { accountLinksErrors } from '../../errors'
import { assertEnabled, codeSchema, errorSchema, jsonBody, noStore } from '../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['account_links.use'] },
}

const openedSchema = z.object({
  otherClubName: z.string().describe('The club whose account joins'),
  receivingEmailHint: z.string().describe('The masked address of this club’s account'),
  joiningEmailHint: z.string().describe('The masked address of the joining account'),
  expiresAt: z.string().describe('When the codes stop working'),
})

export async function POST(request: Request): Promise<Response> {
  try {
    await assertEnabled()
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx?.auth?.sub || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const parsed = codeSchema.safeParse(await jsonBody(request))
    if (!parsed.success) return await accountLinksErrors.throw('handoff_not_found')
    const opened = await openMergeRequest(ctx.container, scope, ctx.auth.sub, parsed.data.code)
    return noStore(Response.json(opened, { status: 201 }))
  } catch (error: unknown) {
    return noStore(errorResponse(error, 'account_links.merges.open'))
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Account links',
  summary: 'Open a merge request and send both codes',
  methods: {
    POST: {
      summary: 'Open a merge request and send both codes',
      description:
        'On the address of the club whose account receives the other one, signed in. Spends the merge code and sends a six-digit code to each account’s own e-mail address; the codes work for 15 minutes.',
      requestBody: { contentType: 'application/json', schema: codeSchema },
      responses: [{ status: 201, description: 'The request is open and both codes were sent', schema: openedSchema }],
      errors: [
        { status: 401, description: 'Not signed in', schema: errorSchema },
        {
          status: 403,
          description: '`club_read_only` — a club of the merge is read-only (its pilot lapsed)',
          schema: errorSchema,
        },
        {
          status: 404,
          description: '`handoff_not_found` (unknown, or another club’s address) or `account_links_off`',
          schema: errorSchema,
        },
        { status: 409, description: '`already_linked`, `club_already_linked`', schema: errorSchema },
        { status: 410, description: '`handoff_expired` — expired or used', schema: errorSchema },
        { status: 429, description: '`merge_locked` — five wrong codes less than 15 minutes ago', schema: errorSchema },
      ],
    },
  },
}
