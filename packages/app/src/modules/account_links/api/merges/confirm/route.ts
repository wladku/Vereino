// `POST /api/account_links/merges/confirm` — both codes (guardian account spec J-GA05 step 3, DD-GA10; phase 4,
// #1142). Signed in with `account_links.use` on the receiving club's address; the request is the session user's newest
// one in this club, never one named by the request. Both codes right: the joining account joins this account and takes
// its password, both rows are written and each address gets a confirmation. A wrong entry answers 400
// `merge_code_wrong` with the attempts left; the fifth answers 429 `merge_locked`.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { confirmMerge } from '../../../services/merges'
import { assertEnabled, errorSchema, jsonBody, noStore } from '../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['account_links.use'] },
}

const bodySchema = z.object({
  codeReceiving: z.string().max(20).describe('The code sent to this club’s account'),
  codeJoining: z.string().max(20).describe('The code sent to the joining account'),
})

const mergedSchema = z.object({ ok: z.literal(true), otherClubName: z.string() })

export async function POST(request: Request): Promise<Response> {
  try {
    await assertEnabled()
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx?.auth?.sub || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body = await jsonBody(request)
    // A malformed entry is a wrong entry: it is counted like one (the command reads the codes).
    const merged = await confirmMerge(ctx.container, scope, ctx.auth.sub, {
      codeReceiving: body.codeReceiving,
      codeJoining: body.codeJoining,
    })
    return noStore(Response.json({ ok: true, ...merged }))
  } catch (error: unknown) {
    return noStore(errorResponse(error, 'account_links.merges.confirm'))
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Account links',
  summary: 'Confirm a merge with both codes',
  methods: {
    POST: {
      summary: 'Confirm a merge with both codes',
      description:
        'The two codes e-mailed for the signed-in user’s open merge request. Five wrong entries lock the request for 15 minutes.',
      requestBody: { contentType: 'application/json', schema: bodySchema },
      responses: [{ status: 200, description: 'The accounts are merged', schema: mergedSchema }],
      errors: [
        {
          status: 400,
          description: '`merge_code_wrong` — `remaining` attempts left',
          schema: errorSchema.extend({ remaining: z.number().optional() }),
        },
        { status: 401, description: 'Not signed in', schema: errorSchema },
        {
          status: 403,
          description: '`club_read_only` — a club of the merge is read-only (its pilot lapsed)',
          schema: errorSchema,
        },
        { status: 404, description: '`merge_not_found` or `account_links_off`', schema: errorSchema },
        {
          status: 409,
          description: '`already_linked`, `club_already_linked`, `conflict`',
          schema: errorSchema,
        },
        { status: 410, description: '`merge_expired`', schema: errorSchema },
        { status: 429, description: '`merge_locked`', schema: errorSchema },
      ],
    },
  },
}
