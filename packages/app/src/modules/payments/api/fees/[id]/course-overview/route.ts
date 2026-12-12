// `GET /api/payments/fees/{id}/course-overview` (course fees spec *API, Command, and Error Contracts*, REQ-CF07; Q-CF11
// approved on #1456; #1491): the treasurer's overview of one course fee — per participant with a live course charge
// of it: the join day (late joiners marked), the day they left the group inside the term, what was charged (net of
// discounts), paid and is outstanding, and a status; filtered, sorted and paged, with the totals over all of them in
// `summary`. Read by the club's treasurer or administrator; another club's fee answers 404.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import {
  assertInScope,
  commandContextForRequest,
  errorResponse,
  scopeContract,
  trustedScopeOf,
} from '@/modules/foundation'
import { paymentsErrors } from '../../../errors'
import {
  COURSE_OVERVIEW_FILTERS,
  COURSE_OVERVIEW_SORTS,
  COURSE_OVERVIEW_STATUSES,
} from '../../../../lib/course-overview'
import { clubClock } from '../../../../services/directory'
import { courseOverview, findLiveFee } from '../../../../services/course-overview'
import { PAYMENTS_READ_KINDS, errorSchema } from '../../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['payments.view'] },
}

const paramsSchema = z.object({ id: z.uuid() })

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  sortField: z.enum(COURSE_OVERVIEW_SORTS).default('name'),
  sortDir: z.enum(['asc', 'desc']).default('asc'),
  filter: z
    .enum(COURSE_OVERVIEW_FILTERS)
    .default('all')
    .describe('`left` (left the group inside the term), `late` (joined after the term start), `outstanding`'),
})

const rowSchema = z.object({
  personId: z.uuid(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  joinedOn: z.string().nullable().describe("The start of the participant's membership in the term"),
  lateJoiner: z.boolean(),
  leftOn: z.string().nullable().describe('The end of the membership when it ends before the term does'),
  chargeCount: z.number().int().describe('Live course charges: one, or one per instalment'),
  charged: z.number().int().describe('Grosz, net of discounts'),
  paid: z.number().int(),
  outstanding: z.number().int(),
  status: z.enum(COURSE_OVERVIEW_STATUSES),
})

const responseSchema = z.object({
  items: z.array(rowSchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
  totalPages: z.number().int(),
  summary: z.object({
    feeId: z.uuid(),
    feeName: z.string(),
    amount: z.number().int().describe('The price of the course, grosz'),
    sessionCount: z.number().int().nullable(),
    startsOn: z.string(),
    endsOn: z.string().nullable(),
    instalmentCount: z.number().int().nullable().describe('Null for a course paid at once'),
    participants: z.number().int(),
    charged: z.number().int(),
    paid: z.number().int(),
    outstanding: z.number().int(),
    lateJoiners: z.number().int(),
    left: z.number().int(),
  }),
})

export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = paramsSchema.parse(await context.params)
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const query = querySchema.parse(Object.fromEntries(new URL(request.url).searchParams))
    const fee = await findLiveFee(ctx.container, scope, id)
    if (!fee) return Response.json({ error: 'Not found' }, { status: 404 })
    await assertInScope(await scopeContract.resolve(ctx), PAYMENTS_READ_KINDS, {
      id: fee.id,
      tenantId: fee.tenantId,
      organizationId: fee.organizationId,
    })
    if (fee.period !== 'course') await paymentsErrors.throw('course_fee_not_course')
    const clock = await clubClock(ctx.container, scope)
    return Response.json(await courseOverview(ctx.container, scope, fee, clock.today, query))
  } catch (error: unknown) {
    return errorResponse(error, 'payments.fees.course_overview')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Payments',
  summary: 'Course overview',
  methods: {
    GET: {
      summary: "A course fee's overview",
      description:
        "Per participant of a course fee (a person with a live course charge of it): the join day and whether they joined after the term start, the day they left the group inside the term, the number of live course charges (one, or one per instalment), what was charged net of discounts, paid and is outstanding, and a status (`overdue`, `open`, `partially_paid`, `paid`). Filtered by `filter`, sorted by `sortField` then by name, and paged; `summary` holds the course and the totals over every participant. Errors: 400 invalid id or query, 401, 403 `scope_denied`, 404 unknown fee (or another club's), 422 `course_fee_not_course`.",
      query: querySchema,
      responses: [{ status: 200, description: 'The course overview', schema: responseSchema }],
      errors: [
        { status: 400, description: 'Invalid id or query', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'scope_denied', schema: errorSchema },
        { status: 404, description: 'Not found', schema: errorSchema },
        { status: 422, description: 'course_fee_not_course', schema: errorSchema },
      ],
    },
  },
}
