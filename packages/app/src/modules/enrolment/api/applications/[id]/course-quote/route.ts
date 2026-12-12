// `GET /api/enrolment/applications/{id}/course-quote?groupId=&startOn=` (course fees spec J-CF03 step 3, REQ-CF03,
// REQ-CF05, UI row "E26 accept sheet"; #1490): what the application's child accepted into `groupId` on `startOn` will
// be charged by the group's course fee — the pro rata preview of the accept sheet, read through `payments.courseQuote`
// in the caller's scope. `quote` is null when the group has no course fee or `payments` is absent (the sheet then shows
// the rule only). An application of a section the caller does not decide, or of another club, answers 404 (D-034); a
// group that is no live group of the application's section answers 422.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { courseQuoteOption } from '../../../../services/views'
import { enrolmentErrors } from '../../../errors'
import { errorSchema, memberContext } from '../../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['enrolment.applications.decide'] },
}

const paramsSchema = z.object({ id: z.uuid() })
const querySchema = z.object({
  groupId: z.uuid().describe("A live group of the application's section"),
  startOn: z.iso.date().describe('The start day of the acceptance (YYYY-MM-DD)'),
})

export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const params = paramsSchema.safeParse(await context.params)
    if (!params.success) return await enrolmentErrors.throw('application_not_found')
    const url = new URL(request.url)
    const query = querySchema.safeParse({
      groupId: url.searchParams.get('groupId') ?? undefined,
      startOn: url.searchParams.get('startOn') ?? undefined,
    })
    if (!query.success) {
      const field = query.error.issues.at(0)?.path.at(0)
      return await enrolmentErrors.throw(field === 'startOn' ? 'start_day_invalid' : 'application_group_invalid')
    }
    const member = await memberContext(request)
    if (!member.ok) return member.error
    const option = await courseQuoteOption(
      { container: member.ctx.container, scope: member.scope, grants: member.grants },
      params.data.id,
      query.data.groupId,
      query.data.startOn,
    )
    if (option === null) return await enrolmentErrors.throw('application_not_found')
    if (option === 'group_invalid') return await enrolmentErrors.throw('application_group_invalid')
    return Response.json(option, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'enrolment.applications.course_quote')
  }
}

const quoteSchema = z.object({
  feeId: z.uuid(),
  amount: z.number().int().describe('grosz the child will be charged; 0 when no planned session is left'),
  price: z.number().int().describe('the course price in grosz'),
  currency: z.literal('PLN'),
  charge: z.enum(['full', 'pro_rata', 'none']),
  sessionsLeft: z.number().int().describe('planned sessions from the start day (or the term start) to the term end'),
  sessionsInTerm: z.number().int().describe('planned sessions of the whole term, the pro rata basis'),
  sessionCount: z.number().int().describe("the course's number of sessions"),
  rule: z.enum(['pro_rata_sessions', 'full']).describe("the fee's late-join rule"),
  startsOn: z.string(),
  endsOn: z.string(),
})

const responseSchema = z.object({
  groupId: z.uuid(),
  startOn: z.string(),
  quote: quoteSchema.nullable().describe('null when the group has no course fee'),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Enrolment',
  summary: 'Course fee preview of an acceptance',
  methods: {
    GET: {
      summary: 'What the child accepted into a group on a start day will be charged by its course fee',
      query: querySchema,
      responses: [{ status: 200, description: 'The quote', schema: responseSchema }],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 404, description: '`application_not_found`', schema: errorSchema },
        { status: 422, description: '`application_group_invalid`, `start_day_invalid`', schema: errorSchema },
      ],
    },
  },
}
