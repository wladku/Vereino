// `GET /api/account_links/all/calendar` — the combined agenda of the caller's own account (guardian account spec
// J-GA04, REQ-GA04, BR-GA9, DD-GA08; #1141): the sessions of the caller and their wards in every linked club, by start,
// each with its club and the page that opens it there. Signed in with `account_links.use`; `from` and `to` are dates
// (`YYYY-MM-DD`, at most 31 days; by default today and the next 13 days), otherwise 400 `range_invalid`. A club that
// fails answers `unavailable` alone. Empty for a single-club user; 404 while the module is off.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { allClubsWindow } from '../../../lib/all-clubs'
import { allClubsCalendar } from '../../../services/all-clubs'
import { accountLinksErrors } from '../../errors'
import { assertEnabled, clubSchema, errorSchema, noStore } from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['account_links.use'] },
}

const querySchema = z.object({
  from: z.string().optional().describe('The first day (`YYYY-MM-DD`); today by default'),
  to: z
    .string()
    .optional()
    .describe('The last day (`YYYY-MM-DD`), at most 31 days in all; 13 days after `from` by default'),
})

const itemSchema = z.object({
  membershipId: z.uuid(),
  clubShortName: z.string(),
  occurrenceId: z.string(),
  title: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  timezone: z.string().describe('The club’s time zone'),
  personFirstName: z.string().nullable().describe('The first names of the people the session concerns'),
  cancelled: z.boolean(),
  path: z.string().describe('The `/club/...` page of the session in its own club'),
})

const answerSchema = z.object({
  from: z.string(),
  to: z.string(),
  clubs: z.array(clubSchema),
  items: z.array(itemSchema),
})

export async function GET(request: Request): Promise<Response> {
  try {
    await assertEnabled()
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx?.auth?.sub || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const params = new URL(request.url).searchParams
    const now = new Date()
    const window = allClubsWindow({ from: params.get('from'), to: params.get('to') }, now.toISOString().slice(0, 10))
    if (!window) return await accountLinksErrors.throw('range_invalid')
    return noStore(Response.json(await allClubsCalendar(ctx.container, scope, ctx.auth.sub, window, now)))
  } catch (error: unknown) {
    return noStore(errorResponse(error, 'account_links.all.calendar'))
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Account links',
  summary: 'The combined agenda of every linked club',
  methods: {
    GET: {
      summary: 'The combined agenda of every linked club',
      description:
        'The sessions of the signed-in user and their wards in every club of their own account, by start, each with its club and the page that opens it there. A club that could not be read answers `state: unavailable`; the others still answer. Empty for a user with an account in one club only.',
      query: querySchema,
      responses: [{ status: 200, description: 'The clubs and their sessions', schema: answerSchema }],
      errors: [
        { status: 400, description: '`range_invalid`', schema: errorSchema },
        { status: 401, description: 'Not signed in', schema: errorSchema },
        { status: 403, description: 'Missing `account_links.use`', schema: errorSchema },
        { status: 404, description: '`account_links_off`', schema: errorSchema },
      ],
    },
  },
}
