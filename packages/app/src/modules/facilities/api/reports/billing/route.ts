// `GET /api/facilities/reports/billing` (season rentals spec the billing list row of *API*; REQ-SR07, DD-SR07; #1244):
// the monthly billing list — the rentals owed in a month of the club zone (confirmed, done, cancelled late, no-show)
// per renter (an unregistered renter's season series as one item, #1302), with their amounts, payment state and the renter's billing details — as JSON or (`format=csv`) as a CSV
// file generated on demand and never stored. Vereino issues no invoices; whoever issues them for the place's owner
// gets this list. Read-only; `facilities.reports.view` (the club administrator through `facilities.*`, the treasurer).
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { billingReportQuerySchema } from '../../../data/validators'
import { billingListCsv } from '../../../lib/billing'
import { RENTAL_CHARGE_STATES } from '../../../lib/rental-record'
import { RENTAL_STATUSES, RENTER_TYPES } from '../../../lib/rentals'
import { billingReport } from '../../../services/billing'
import { billingDetailsSchema, errorSchema } from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['facilities.reports.view'] },
}

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const parsed = billingReportQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams))
    if (!parsed.success) {
      return Response.json({ error: 'Invalid query', code: 'report_query_invalid' }, { status: 400 })
    }
    const list = await billingReport(ctx, scope, {
      month: parsed.data.month,
      needsInvoice: parsed.data.needsInvoice === 'true',
    })
    if (parsed.data.format === 'csv') {
      return new Response(billingListCsv(list), {
        headers: {
          'content-type': 'text/csv; charset=utf-8',
          'content-disposition': `attachment; filename="billing-list-${list.month}.csv"`,
          'cache-control': 'private, no-store',
        },
      })
    }
    return Response.json(list, { headers: { 'cache-control': 'private, no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'facilities.reports.billing')
  }
}

const rentalSchema = z.object({
  id: z.uuid(),
  placeId: z.uuid(),
  placeName: z.string(),
  start: z.string(),
  end: z.string(),
  units: z.number().int(),
  amount: z.number().int().describe('Minor units'),
  status: z.enum(RENTAL_STATUSES),
  chargeState: z.enum(RENTAL_CHARGE_STATES).describe('`none` without a charge (or without `payments`)'),
  paid: z.boolean().describe('The charge is paid; without a charge, the rental is confirmed or done (rental register)'),
  series: z
    .object({
      id: z.uuid(),
      startsOn: z.string().nullable().describe('`YYYY-MM-DD`, the first date of the series (club zone)'),
      endsOn: z.string().nullable().describe('`YYYY-MM-DD`, the last date of the series (club zone)'),
    })
    .nullable()
    .describe('The season series the rental is a date of; null for a one-off rental'),
})

const responseSchema = z.object({
  month: z.string(),
  timeZone: z.string(),
  currency: z.string(),
  items: z.array(
    z.object({
      key: z
        .string()
        .describe(
          '`institution:<id>`, `person:<id>`, or for an unregistered renter `series:<id>` (a season series) or `rental:<id>`',
        ),
      renter: z.object({ type: z.enum(RENTER_TYPES), id: z.uuid().nullable(), name: z.string() }),
      billing: billingDetailsSchema.nullable().describe('The details of the renter’s latest rental with any'),
      rentals: z.array(rentalSchema),
      total: z.number().int(),
      paid: z.number().int(),
      open: z.number().int(),
    }),
  ),
  total: z.number().int().describe('The number of items'),
  totals: z.object({ amount: z.number().int(), paid: z.number().int(), open: z.number().int() }),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Facilities',
  summary: 'Monthly billing list of rentals',
  methods: {
    GET: {
      summary: 'Read the billing list of a month, as JSON or CSV',
      description:
        'The rentals that start in the month (club zone) and are owed — confirmed, done, cancelled late or no-show — per renter: one item per registered institution or person, one per unregistered renter’s season series or one-off rental. Each rental names its season series. Each item carries the billing details of the renter’s latest rental with any, the rentals with amount, charge state and whether they are paid, and the total, paid and open sums (minor units). `needsInvoice=true` keeps the renters whose details ask for an invoice. `format=csv` answers a UTF-8 CSV file with one line per rental (its season series in `series_id` and `series_period`). Vereino issues no invoices.',
      query: billingReportQuerySchema,
      responses: [
        {
          status: 200,
          description: 'The list (or, with `format=csv`, a `text/csv` file)',
          schema: responseSchema,
        },
      ],
      errors: [
        { status: 400, description: '`report_query_invalid`', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Without `facilities.reports.view`', schema: errorSchema },
      ],
    },
  },
}
