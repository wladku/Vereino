// `GET /api/account_links/me` — the clubs of the caller's own account, for the club switcher (guardian account spec
// J-GA02, DD-GA11; #1139). Signed in with `account_links.use`; the account comes only from the session user's own row.
// Empty for a single-club user. Each club carries only its display data (name, short name, colour, address) and the
// membership id the switcher sends to `POST handoffs`; the account id never leaves. While the module is off it
// answers an empty list (not 404), so the switcher on every member page stays silent.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { linkedClubs } from '../../services/links'
import { accountLinksEnabled } from '../../lib/rules'
import { errorSchema } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['account_links.use'] },
}

const accentSchema = z.object({ color: z.string(), foreground: z.string() }).nullable()

const meSchema = z.object({
  clubs: z.array(
    z.object({
      membershipId: z.uuid(),
      name: z.string(),
      shortName: z.string(),
      accent: accentSchema,
      address: z.string().nullable(),
      current: z.boolean(),
      updatedAt: z.string().describe('The row’s version, sent back by an unlink'),
    }),
  ),
})

export async function GET(request: Request): Promise<Response> {
  try {
    // While the module is off the switcher has nothing to show: an empty list, not a 404, so the member pages that
    // mount the switcher see no refusal (#483).
    if (!accountLinksEnabled(process.env)) {
      return Response.json({ clubs: [] }, { headers: { 'Cache-Control': 'private, no-store' } })
    }
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx?.auth?.sub || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const clubs = await linkedClubs(ctx.container, scope, ctx.auth.sub)
    return Response.json({ clubs }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'account_links.me.read')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Account links',
  summary: 'The clubs of the own account',
  methods: {
    GET: {
      summary: 'The clubs of the own account',
      description:
        'The clubs linked to the signed-in user’s own account, with their display data and the current club first; empty for a user with an account in one club only, and while account links are off.',
      responses: [{ status: 200, description: 'The linked clubs', schema: meSchema }],
      errors: [
        { status: 401, description: 'Not signed in', schema: errorSchema },
        { status: 403, description: 'Missing `account_links.use`', schema: errorSchema },
      ],
    },
  },
}
