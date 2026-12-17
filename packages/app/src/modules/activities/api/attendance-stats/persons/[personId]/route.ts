// `GET /api/activities/attendance-stats/persons/{personId}` (E51, D-068; spec REQ-ST06, REQ-ST07, REQ-ST09; phase 3,
// #1707): one person's own attendance per group — this month, last month and the season with the excused share, and
// the sessions missed this month — for the person themself or a guardian (`services/attendance-stats.ts`). The answer
// holds no fading flag, no last-four-weeks block, no group numbers and no other person (spec *Security*: enforced by
// the shape). Read only; `cache-control: private, no-store`.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { readPersonAttendance } from '../../../../services/attendance-stats'
import { errorSchema } from '../../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['activities.attendance.declare'] },
}

const paramsSchema = z.object({ personId: z.uuid() })

export async function GET(request: Request, context: { params: Promise<{ personId: string }> }): Promise<Response> {
  try {
    const { personId } = paramsSchema.parse(await context.params)
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const view = await readPersonAttendance(ctx, scope, personId)
    return Response.json(view, { headers: { 'cache-control': 'private, no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.attendance_stats.person')
  }
}

const periodSchema = z.object({
  from: z.string().describe('First club-zone day, YYYY-MM-DD'),
  to: z.string().describe('Last club-zone day counted, YYYY-MM-DD (at most today)'),
  counted: z.number().int().describe('Counted sessions: settled trainings with a coach’s mark inside the membership'),
  attended: z.number().int().describe('Of them present or late'),
  excused: z.number().int().describe('Of them excused absences (they lower the rate)'),
  ratePct: z
    .number()
    .int()
    .nullable()
    .describe('attended ÷ counted as a whole percent; null without a counted session'),
  excusedPct: z
    .number()
    .int()
    .nullable()
    .describe('excused ÷ counted as a whole percent; null without a counted session'),
})

const responseSchema = z.object({
  person: z.object({ id: z.uuid() }),
  groups: z.array(
    z.object({
      groupId: z.uuid(),
      groupName: z.string(),
      sectionId: z.uuid(),
      thisMonth: periodSchema,
      lastMonth: periodSchema,
      season: periodSchema,
      missedThisMonth: z.array(z.object({ occurrenceId: z.uuid(), startAt: z.string(), excused: z.boolean() })),
    }),
  ),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'A person’s own attendance statistics',
  methods: {
    GET: {
      summary: 'A person’s attendance this month, last month and this season, per group',
      description:
        'For the person themself or an active guardian of them. Counts the person’s settled trainings by the same rules as the group view (status `done`, a coach’s mark, a participant membership on the day; late counts as present; an excused absence lowers the rate and is shown apart). One entry per active group where the person was a participant during the group’s season (open or closed membership), sorted by name, with the sessions not attended this month. Never a fading flag, group numbers or another person. Errors: 403 without `activities.attendance.declare`; 404 for an unknown person, a person of another club, or a person who is neither the caller nor their ward.',
      responses: [{ status: 200, description: 'The person’s statistics', schema: responseSchema }],
      errors: [
        { status: 400, description: 'Validation failed', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Missing feature', schema: errorSchema },
        { status: 404, description: 'Not found', schema: errorSchema },
      ],
    },
  },
}
