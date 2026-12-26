// `/api/club_core/access-state` (club access state spec *API* table, REQ-AS02; Q-AS02 approved by the owner on #1529,
// 2026-12-13): the access state of the caller's own club as the club administrator sees it in the panel banner and the
// club settings — status, term end, days left, first paid month, price guarantee, the contact, the banner and (while
// the restriction switch is on) the restriction stage with its cause and dates. The club is always the session's trusted scope,
// never input. `accessState` is null when the club has none: the banner reads this on every backend page, so no
// state is not an error.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { ACCESS_STATUSES, RESTRICTION_CAUSES, RESTRICTION_STAGES } from '../../lib/access-state'
import { CLUB_CORE_ACCESS_STATE, type ClubCoreAccessState } from '../../services/access-state'
import { errorSchema } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['club_core.manage'] },
}

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const accessState = await ctx.container.resolve<ClubCoreAccessState>(CLUB_CORE_ACCESS_STATE).viewOf(scope)
    return Response.json({ accessState }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'club_core.access_state.read')
  }
}

const date = z.string().nullable()

export const accessStateViewSchema = z.object({
  status: z.enum(ACCESS_STATUSES),
  termEndsOn: date.describe('The last day of the term (club calendar); null before it starts'),
  daysLeft: z.number().int().nullable().describe("Days from the club's today to the term end; negative after it"),
  firstPaidMonth: date.describe('The first day of the first paid month'),
  priceGuaranteedUntil: date,
  contactEmail: z.string().nullable().describe('Whom the club contacts about its access'),
  banner: z
    .enum(['ending', 'ended'])
    .nullable()
    .describe('`ending` while deciding, `ended` after the end without a decision'),
  restrictionStage: z
    .enum(RESTRICTION_STAGES)
    .nullable()
    .describe('The restriction stage; null while the restriction switch is off'),
  restrictionCause: z
    .enum(RESTRICTION_CAUSES)
    .nullable()
    .describe(
      'Why the club is restricted (`pilot_ended` or `payment_overdue`, #1953); null with no restriction stage. A restriction stored without a cause reads as `pilot_ended`',
    ),
  readOnlyFrom: date.describe('The first read-only day of a restriction (club calendar)'),
  deletionDate: date.describe('Due for deletion from this day; nothing is deleted automatically'),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Club core',
  summary: "The club's access state",
  methods: {
    GET: {
      summary: "Read the caller's club access state",
      description:
        "The access state of the caller's own club as the club administrator sees it in the settings and the panel banner. Set only by a writer's club job through the command `club_core.access_state.set`. `accessState` is null when the club has none.",
      responses: [
        {
          status: 200,
          description: "The club's access state, or null",
          schema: z.object({ accessState: accessStateViewSchema.nullable() }),
        },
      ],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Missing `club_core.manage`', schema: errorSchema },
      ],
    },
  },
}
