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
import { COURSE_LEAVE_RULES, COURSE_LEAVE_STATUSES } from '../../../../lib/course-leave'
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
  leave: z
    .object({
      id: z.uuid(),
      status: z.enum(COURSE_LEAVE_STATUSES).exclude(['superseded']),
      leftOn: z.string(),
      usedSessions: z.number().int(),
      basisSessions: z.number().int(),
      chargedAmount: z.number().int(),
      paidAmount: z.number().int(),
      owedAmount: z.number().int(),
      refundAmount: z.number().int(),
      settlementAmount: z.number().int().describe('What a settlement charge asks for: `owed − paid` when above zero'),
      cancelCount: z.number().int().describe('Open course charges the confirmation cancels (or cancelled)'),
      refundOutstanding: z.number().int().describe('What remains to refund of a confirmed settlement'),
      decisionReason: z.string().nullable().describe('Never sent in the list (null)'),
      decidedAt: z.string().nullable(),
      updatedAt: z.string().describe('The lock token confirm and waive send'),
    })
    .nullable()
    .describe('The leave settlement (#1492): proposed, confirmed or waived; null without one'),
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
    leaveRule: z.enum(COURSE_LEAVE_RULES).describe("The club's rule for leaving mid-course (#1492)"),
    settlementsToReview: z.number().int().describe('Proposed settlements waiting for the treasurer'),
    refundOutstanding: z.number().int().describe('What confirmed settlements still have to refund, grosz'),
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
        "Per participant of a course fee (a person with a live course charge of it): the join day and whether they joined after the term start, the day they left the group inside the term, the number of live course charges (one, or one per instalment), what was charged net of discounts, paid and is outstanding, a status (`overdue`, `open`, `partially_paid`, `paid`) and the leave settlement (#1492; once confirmed, only its own charge counts as outstanding). Filtered by `filter`, sorted by `sortField` then by name, and paged; `summary` holds the course and the totals over every participant. Errors: 400 invalid id or query, 401, 403 `scope_denied`, 404 unknown fee (or another club's), 422 `course_fee_not_course`.",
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
