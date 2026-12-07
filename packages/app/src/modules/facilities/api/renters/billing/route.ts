// `GET /api/facilities/renters/billing` (season rentals spec the renter billing row of *API*; REQ-SR06, DD-SR06;
// #1244): the billing details of a registered renter's (institution or person) latest rental with any, to prefill the
// rental form. An unregistered renter is never prefilled (no id). Only the club administrator reads billing details
// (403 `scope_denied` for the facility attendant); a renter of another club answers `{ billing: null }` like an unknown
// one. Without a renter it answers `{ billing: null }`: the forms ask it once whether to show the billing section.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, scopeContract, trustedScopeOf } from '@/modules/foundation'
import { renterBillingQuerySchema } from '../../../data/validators'
import { billingDetailsAllowed } from '../../../lib/place-scope'
import { renterBilling } from '../../../services/billing'
import { billingDetailsSchema, errorSchema } from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['facilities.rentals.manage'] },
}

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    if (!billingDetailsAllowed(await scopeContract.resolve(ctx), true)) {
      return Response.json({ error: 'Forbidden', code: 'scope_denied' }, { status: 403 })
    }
    const parsed = renterBillingQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams))
    if (!parsed.success) {
      return Response.json({ error: 'Invalid query', code: 'renter_billing_query_invalid' }, { status: 400 })
    }
    const { renterType, renterId } = parsed.data
    const billing = renterType && renterId ? await renterBilling(ctx.container, scope, { renterType, renterId }) : null
    return Response.json({ billing }, { headers: { 'cache-control': 'private, no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'facilities.renters.billing')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Facilities',
  summary: 'Billing details of a registered renter',
  methods: {
    GET: {
      summary: 'Read the billing details of a registered renter’s latest rental, to prefill a rental form',
      description:
        'Club administrator only. The details of the latest rental (by creation) of the institution or person that carries any billing detail; `billing: null` when none does, or the renter is unknown in the club. Without `renterType` and `renterId` (both or neither) it answers `billing: null`: a 200 tells a form to show the billing section.',
      query: renterBillingQuerySchema,
      responses: [
        {
          status: 200,
          description: 'The details, or null',
          schema: z.object({ billing: billingDetailsSchema.nullable() }),
        },
      ],
      errors: [
        { status: 400, description: '`renter_billing_query_invalid`', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        {
          status: 403,
          description: 'Without `facilities.rentals.manage`, or `scope_denied` (not the club administrator)',
          schema: errorSchema,
        },
      ],
    },
  },
}
