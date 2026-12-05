// `/api/pilot_register/club-status` (pilot register spec *API* table, REQ-PR09, REQ-PR10, REQ-PR11; #995): the pilot of
// the caller's own club — status, end date, days left, first paid month, price guarantee, the operator's contact and
// which banner the panel shows. For the club administrator (`club_core.manage`); the club is always the session's
// trusted scope, never input. `pilot` is null when the club has no counted row (also when the operator scope is not
// configured): the banner reads this on every backend page, and a 404 there would put a failed request in the console
// of every club without a pilot (a deliberate change from the spec's "404", recorded in its changelog).
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { LAPSE_STAGES } from '../../lib/lapse'
import { PILOT_STATUSES } from '../../lib/status'
import { readClubStatus } from '../../services/register'
import { NO_STORE, errorSchema } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['club_core.manage'] },
}

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const pilot = await readClubStatus(ctx.container, scope)
    return Response.json({ pilot }, { headers: NO_STORE })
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
    .describe('Phase 4: the lapse after an end without a decision; null while the operator lapse switch is off'),
  readOnlyFrom: date.describe('The first read-only day of a lapse (club time zone)'),
  deletionDate: date.describe('Due for deletion from this day; nothing is deleted automatically'),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Pilot register',
  summary: "The club's pilot",
  methods: {
    GET: {
      summary: "Read the caller's club pilot dates",
      description:
        "The free pilot of the caller's own club as the club administrator sees it in the settings and the panel banner: status, end date, first paid month, price guarantee, the operator's contact and (phase 4, lapse switch on) the lapse stage with its dates. `pilot` is null when the club has no counted pilot.",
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
