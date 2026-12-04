// `GET /api/account_links/all/actions` — what needs action in each club of the caller's own account (guardian account
// spec J-GA04, REQ-GA04, BR-GA9, DD-GA08; #1141): undeclared attendance, open charges, unread threads and missing
// consents, each with the page that handles it in its club. Signed in with `account_links.use`; the account comes
// only from the session user's own row; each club's part is computed by the modules' contributors as that club's own
// user, and a club that fails answers `unavailable` alone. Empty for a single-club user; 404 while the module is off.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { ACTION_KINDS } from '../../../lib/all-clubs'
import { allClubsActions } from '../../../services/all-clubs'
import { assertEnabled, clubSchema, errorSchema, noStore } from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['account_links.use'] },
}

const actionSchema = z.object({
  kind: z.enum(ACTION_KINDS),
  count: z.number().int().min(1),
  detail: z.string().nullable().describe('A short text the module formats (an amount), or null'),
  dueDate: z.string().nullable().describe('The nearest due date (`YYYY-MM-DD`), or null'),
  path: z.string().describe('The `/club/...` page that handles it, in its own club'),
})

const answerSchema = z.object({ clubs: z.array(clubSchema.extend({ items: z.array(actionSchema) })) })

export async function GET(request: Request): Promise<Response> {
  try {
    await assertEnabled()
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx?.auth?.sub || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    return noStore(Response.json(await allClubsActions(ctx.container, scope, ctx.auth.sub)))
  } catch (error: unknown) {
    return noStore(errorResponse(error, 'account_links.all.actions'))
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Account links',
  summary: 'What needs action in every linked club',
  methods: {
    GET: {
      summary: 'What needs action in every linked club',
      description:
        'For each club of the signed-in user’s own account (the current club first): undeclared attendance, open charges, unread threads and missing consents of the user and their wards, each with the page that handles it in that club. A club that could not be read answers `state: unavailable` with no items; the others still answer. Empty for a user with an account in one club only.',
      responses: [{ status: 200, description: 'The clubs and their items', schema: answerSchema }],
      errors: [
        { status: 401, description: 'Not signed in', schema: errorSchema },
        { status: 403, description: 'Missing `account_links.use`', schema: errorSchema },
        { status: 404, description: '`account_links_off`', schema: errorSchema },
      ],
    },
  },
}
