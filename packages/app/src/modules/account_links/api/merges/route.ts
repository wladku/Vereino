// `POST /api/account_links/merges` — start merging an existing account of another club (guardian account spec J-GA05
// steps 1–2, DD-GA10; phase 4, #1142). Signed in with `account_links.use` on the joining club's address; the body
// names the receiving club's address as the person typed it (the D-024 slug lookup). Answers 201 with that club's link
// page and a single-use `merge` code bound to this user, valid 15 minutes. 404 `merge_address_unknown` for an address
// that names no other club; 409 `already_linked` when this account is already linked (unlink first). Three per user
// per day.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, enforceFailClosedLimit, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { MERGE_DAILY_LIMIT } from '../../lib/rules'
import { startMerge } from '../../services/merges'
import { accountLinksErrors } from '../errors'
import { addressSchema, assertEnabled, errorSchema, jsonBody, noStore } from '../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['account_links.use'] },
}

const bodySchema = z.object({
  receivingSlug: z
    .string()
    .min(1)
    .max(300)
    .describe('The address of the club whose account receives this one: `orlik`, `orlik.<club domain>` or its URL'),
})

export async function POST(request: Request): Promise<Response> {
  try {
    await assertEnabled()
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx?.auth?.sub || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const parsed = bodySchema.safeParse(await jsonBody(request))
    if (!parsed.success) return await accountLinksErrors.throw('merge_address_unknown')
    const limited = await enforceFailClosedLimit(ctx.container, {
      config: MERGE_DAILY_LIMIT,
      key: ctx.auth.sub,
      options: { failClosed: true },
    })
    if (limited) return noStore(limited)
    const started = await startMerge(ctx.container, scope, ctx.auth.sub, parsed.data.receivingSlug)
    return noStore(Response.json(started, { status: 201 }))
  } catch (error: unknown) {
    return noStore(errorResponse(error, 'account_links.merges.create'))
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Account links',
  summary: 'Start merging an account of another club',
  methods: {
    POST: {
      summary: 'Start merging an account of another club',
      description:
        'On the address of the club whose account joins. Issues a single-use code, valid for 15 minutes, for the club whose account receives it and answers that club’s page, where the person signs in and proves both e-mail addresses.',
      requestBody: { contentType: 'application/json', schema: bodySchema },
      responses: [{ status: 201, description: 'The page on the receiving club’s address', schema: addressSchema }],
      errors: [
        { status: 401, description: 'Not signed in', schema: errorSchema },
        {
          status: 403,
          description: '`club_read_only` — a club of the merge is read-only (its pilot lapsed)',
          schema: errorSchema,
        },
        { status: 404, description: '`merge_address_unknown` or `account_links_off`', schema: errorSchema },
        { status: 409, description: '`already_linked` — this account is already linked', schema: errorSchema },
        { status: 429, description: 'Three merges started today', schema: z.object({ error: z.string() }) },
      ],
    },
  },
}
