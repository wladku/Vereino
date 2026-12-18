// `GET /api/activities/attendance-stats/overview` (E51, D-068; spec REQ-ST04, J-ST02; phase 2, #1706): the coach's
// Start card — this month and the season across the groups they coach, each group in its own season, and the
// unsettled trainings to close (`services/attendance-stats.ts`). Read only; `cache-control: private, no-store`.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { readAttendanceOverview } from '../../../services/attendance-stats'
import { errorSchema } from '../../shared'
import { periodSchema, unsettledSchema } from '../schemas'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['activities.reports.view_own'] },
}

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const overview = await readAttendanceOverview(ctx, scope)
    return Response.json(overview, { headers: { 'cache-control': 'private, no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.attendance_stats.overview')
  }
}

const responseSchema = z.object({
  groups: z.number().int().describe('How many live, active groups the caller coaches; 0 hides the card'),
  thisMonth: periodSchema,
  season: periodSchema.describe('Pooled over the groups, each counted in its own season up to today'),
  unsettled: unsettledSchema,
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Attendance across my groups',
  methods: {
    GET: {
      summary: 'The coach’s Start card: this month, the season and the unsettled trainings across their groups',
      description:
        'The groups are the caller’s coached groups (an active `coach` or `assistant` membership of a live, active group). The numbers pool every child’s counted sessions of every group (settled trainings with a coach’s mark inside the membership; late counts as present; an excused absence lowers the rate and is shown apart); each group counts its own season. `unsettled` lists past planned trainings of the groups’ seasons, oldest first (at most 20, with the total). Errors: 403 without `activities.reports.view_own`; 422 `attendance_stats_too_many_groups` above 200 coached groups.',
      responses: [{ status: 200, description: 'The Start card', schema: responseSchema }],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Missing feature', schema: errorSchema },
        { status: 422, description: 'attendance_stats_too_many_groups', schema: errorSchema },
      ],
    },
  },
}
