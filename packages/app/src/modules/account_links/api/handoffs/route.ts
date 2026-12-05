// `POST /api/account_links/handoffs` — the club switcher (guardian account spec J-GA02, DD-GA04; #1139). Signed in with
// `account_links.use`; the body names another membership of the caller's own account (from `GET me`). Answers 201
// with that club's page and a single-use `switch` code valid for 60 seconds; 404 `membership_not_found` for any id
// that is not a membership of the caller's account in another club (D-034). The admin panel's switcher (E39-S07, #1148)
// sends `returnPath: '/backend'`; the redeem keeps it only for a staff user of the other club.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { returnPathOf } from '../../lib/rules'
import { issueSwitch } from '../../services/links'
import { accountLinksErrors } from '../errors'
import { addressSchema, assertEnabled, errorSchema, jsonBody, noStore } from '../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['account_links.use'] },
}

const bodySchema = z.object({
  targetMembershipId: z.uuid(),
  returnPath: z
    .string()
    .max(512)
    .nullable()
    .optional()
    .describe('A `/club/...` path, or a `/backend/...` path of the admin panel, to open in the other club'),
})

export async function POST(request: Request): Promise<Response> {
  try {
    await assertEnabled()
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx?.auth?.sub || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const parsed = bodySchema.safeParse(await jsonBody(request))
    if (!parsed.success) return await accountLinksErrors.throw('membership_not_found')
    const returnPath = returnPathOf(parsed.data.returnPath)
    if (!returnPath.ok) return await accountLinksErrors.throw('return_path_invalid')
    const issued = await issueSwitch(ctx.container, scope, ctx.auth.sub, {
      targetMembershipId: parsed.data.targetMembershipId,
      returnPath: returnPath.path,
    })
    return noStore(Response.json(issued, { status: 201 }))
  } catch (error: unknown) {
    return noStore(errorResponse(error, 'account_links.handoffs.create'))
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Account links',
  summary: 'Switch to another linked club',
  methods: {
    POST: {
      summary: 'Switch to another linked club',
      description:
        'Issues a single-use code, valid for 60 seconds, for another club of the caller’s own account and answers that club’s page. The other club signs the person in as its own account after a confirmation tap.',
      requestBody: { contentType: 'application/json', schema: bodySchema },
      responses: [{ status: 201, description: 'The page on the other club’s address', schema: addressSchema }],
      errors: [
        { status: 401, description: 'Not signed in', schema: errorSchema },
        { status: 404, description: '`membership_not_found` or `account_links_off`', schema: errorSchema },
        { status: 422, description: '`return_path_invalid`', schema: errorSchema },
      ],
    },
  },
}
