// `/api/pilot_register/club-status` — deprecated (club access state spec DD-AS08, Q-AS02 approved by the owner on
// #1529, 2026-12-13): the old path of the club administrator's read, kept for one deprecation window as an alias of
// `GET /api/club_core/access-state`. It reads the club's access state through `clubCore.accessState` and maps it back
// to the old shape (`{ pilot }`, `pilot` for the access status `trial`, `awaiting_activation` for `awaiting_start`).
// For the club administrator (`club_core.manage`); the club is always the session's trusted scope, never input.
// `pilot` is null when the club has no access state (no counted row, or the operator scope is not configured).
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import type { ClubCoreAccessState } from '../../../club_core/services/access-state'
import { legacyClubStatusOf } from '../../lib/access-state-map'
import { LAPSE_STAGES } from '../../lib/lapse'
import { PILOT_STATUSES } from '../../lib/status'
import { errorSchema } from '../shared'

/** `club_core`'s DI token of the access state read (a module reaches another only through DI). */
const CLUB_CORE_ACCESS_STATE = 'clubCore.accessState'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['club_core.manage'] },
}

/** RFC 9745 `Deprecation` (the day the alias was deprecated) and the successor (RFC 8288). */
const DEPRECATION_HEADERS = {
  'Cache-Control': 'no-store',
  Deprecation: '@1797120000',
  Link: '</api/club_core/access-state>; rel="successor-version"',
}

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const view = await ctx.container.resolve<ClubCoreAccessState>(CLUB_CORE_ACCESS_STATE).viewOf(scope)
    return Response.json({ pilot: view ? legacyClubStatusOf(view) : null }, { headers: DEPRECATION_HEADERS })
  } catch (error: unknown) {
    return errorResponse(error, 'pilot_register.club_status.read')
  }
}

const date = z.string().nullable()

const clubPilotSchema = z.object({
  status: z.enum(PILOT_STATUSES),
  endDate: date.describe('The last day of the free pilot (club time zone); null before the start'),
  daysLeft: z.number().int().nullable().describe("Days from the club's today to the end; negative after it"),
  firstPaidMonth: date.describe('The first day of the first paid month'),
  priceGuaranteedUntil: date,
  contactEmail: z.string().nullable().describe("The operator's contact (`VEREINO_OPERATOR_CONTACT_EMAIL`)"),
  banner: z
    .enum(['ending', 'ended'])
    .nullable()
    .describe('`ending` while deciding, `ended` after the end without a decision'),
  lapseStage: z
    .enum(LAPSE_STAGES)
    .nullable()
    .describe('The lapse after an end without a decision; null while the operator lapse switch is off'),
  readOnlyFrom: date.describe('The first read-only day of a lapse (club time zone)'),
  deletionDate: date.describe('Due for deletion from this day; nothing is deleted automatically'),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Pilot register',
  summary: "The club's pilot (deprecated)",
  methods: {
    GET: {
      summary: "Read the caller's club pilot dates (deprecated: use GET /api/club_core/access-state)",
      description:
        "Deprecated alias of `GET /api/club_core/access-state` (#1529), kept for one deprecation window: the caller's club access state in the old shape. `pilot` is null when the club has no access state.",
      responses: [
        {
          status: 200,
          description: "The club's pilot, or null",
          schema: z.object({ pilot: clubPilotSchema.nullable() }),
        },
      ],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Missing `club_core.manage`', schema: errorSchema },
      ],
    },
  },
}
