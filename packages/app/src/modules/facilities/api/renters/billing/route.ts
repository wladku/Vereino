// `GET /api/facilities/renters/billing` (season rentals spec the renter billing row of *API*; REQ-SR06, DD-SR06;
// #1244): the billing details of a registered renter's (institution or person) latest rental with any, to prefill the
// rental form. An unregistered renter is never prefilled (no id). Only the club administrator reads billing details
// (403 `scope_denied` for the facility attendant); a renter of another club answers `{ billing: null }` like an unknown
// one. Without a renter it is the forms' access probe and answers 200 `{ billing: null, allowed }` to every caller with
// `facilities.rentals.manage`: a 403 there would put a "Failed to load resource" error in the attendant's console on
// every rental page (TEST-R13), whatever the client does with it.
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
    const parsed = renterBillingQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams))
    if (!parsed.success) {
      return Response.json({ error: 'Invalid query', code: 'renter_billing_query_invalid' }, { status: 400 })
    }
    const allowed = billingDetailsAllowed(await scopeContract.resolve(ctx), true)
    const { renterType, renterId } = parsed.data
    if (!renterType || !renterId) {
      return Response.json({ billing: null, allowed }, { headers: { 'cache-control': 'private, no-store' } })
    }
    if (!allowed) return Response.json({ error: 'Forbidden', code: 'scope_denied' }, { status: 403 })
    const billing = await renterBilling(ctx.container, scope, { renterType, renterId })
    return Response.json({ billing, allowed }, { headers: { 'cache-control': 'private, no-store' } })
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
        'Club administrator only. The details of the latest rental (by creation) of the institution or person that carries any billing detail; `billing: null` when none does, or the renter is unknown in the club. Without `renterType` and `renterId` (both or neither) it is the access probe: 200 `{ billing: null, allowed }` for every caller with `facilities.rentals.manage`, where `allowed` tells a form whether to show the billing section (false for the facility attendant).',
      query: renterBillingQuerySchema,
      responses: [
        {
          status: 200,
          description: 'The details, or null',
          schema: z.object({ billing: billingDetailsSchema.nullable(), allowed: z.boolean() }),
        },
      ],
      errors: [
        { status: 400, description: '`renter_billing_query_invalid`', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        {
          status: 403,
          description:
            'Without `facilities.rentals.manage`, or `scope_denied` (a renter is named and the caller is not the club administrator)',
          schema: errorSchema,
        },
      ],
    },
  },
}
