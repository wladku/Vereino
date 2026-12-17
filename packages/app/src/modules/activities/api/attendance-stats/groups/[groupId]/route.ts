// `GET /api/activities/attendance-stats/groups/{groupId}` (E51, D-068; spec REQ-ST01–ST03, REQ-ST05, REQ-ST08; phase 1,
// #1687): one group's attendance statistics — this month, last month and the season with the excused share, the
// unsettled trainings, and the children sorted from the lowest season rate with the fading flag
// (`services/attendance-stats.ts`). Read only; `cache-control: private, no-store`.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { readGroupAttendance } from '../../../../services/attendance-stats'
import { errorSchema } from '../../../shared'

export const metadata = {
  // `activities.reports.view` or `.view_own` (either one; checked in the service, 403 `scope_denied` without both).
  GET: { requireAuth: true },
}

const paramsSchema = z.object({ groupId: z.uuid() })

export async function GET(request: Request, context: { params: Promise<{ groupId: string }> }): Promise<Response> {
  try {
    const { groupId } = paramsSchema.parse(await context.params)
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const view = await readGroupAttendance(ctx, scope, groupId)
    return Response.json(view, { headers: { 'cache-control': 'private, no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.attendance_stats.group')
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

const missedSchema = z.object({ occurrenceId: z.uuid(), startAt: z.string(), excused: z.boolean() })

const responseSchema = z.object({
  group: z.object({
    id: z.uuid(),
    name: z.string(),
    sectionId: z.uuid(),
    season: z.object({ from: z.string(), to: z.string(), source: z.enum(['season', 'default']) }),
  }),
  thisMonth: periodSchema,
  lastMonth: periodSchema,
  season: periodSchema,
  unsettled: z.object({
    total: z.number().int(),
    items: z.array(z.object({ occurrenceId: z.uuid(), groupId: z.uuid(), groupName: z.string(), startAt: z.string() })),
  }),
  children: z.array(
    z.object({
      personId: z.uuid(),
      displayName: z.string(),
      thisMonth: periodSchema,
      lastMonth: periodSchema,
      season: periodSchema,
      last4Weeks: periodSchema,
      fading: z.boolean(),
      missedThisMonth: z.array(missedSchema),
    }),
  ),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Attendance statistics of a group',
  methods: {
    GET: {
      summary: 'A group’s attendance this month, last month and this season, with its children',
      description:
        'Counts settled trainings only (status `done`; matches and other types never count): a child counts in a session when the coach marked them and they were a participant of the group on the day it ran. Late counts as present; an excused absence (a final “no” declared before the start) lowers the rate and is shown apart. The group’s numbers pool every child’s sessions. The season is the group’s season when it has started and spans at most 400 days, else 1 September – 31 August. `unsettled` lists past planned trainings of the season (at most 20, with the total). `children` are the participants open today, sorted from the lowest season rate (no rate last); `fading` is set when a child has at least 3 counted sessions in the last 28 days and attended fewer than half. With `activities.reports.view` the club administrator reads any group and a coordinator the groups of their sections; with `activities.reports.view_own` a coach the groups they coach. Errors: 403 `scope_denied` without either feature; 404 `report_group_not_found` for an unknown, inactive or out-of-reach group (also another club’s).',
      responses: [{ status: 200, description: 'The group’s statistics', schema: responseSchema }],
      errors: [
        { status: 400, description: 'Validation failed', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'scope_denied', schema: errorSchema },
        { status: 404, description: 'report_group_not_found', schema: errorSchema },
      ],
    },
  },
}
