// `GET /api/activities/attendance-stats/groups` (E51, D-068; spec REQ-ST05, J-ST03; phase 2, #1706): the staff list
// of `/club/attendance` — the caller's groups with this month, the season and the unsettled count, by section then
// name (S6.4 list shape plus the sections of the caller's groups for the filter). Read only;
// `cache-control: private, no-store`.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { ATTENDANCE_STATS_MAX_PAGE_SIZE, ATTENDANCE_STATS_PAGE_SIZE } from '../../../lib/attendance-stats'
import { readGroupList } from '../../../services/attendance-stats'
import { errorSchema } from '../../shared'
import { periodSchema } from '../schemas'

export const metadata = {
  // `activities.reports.view` or `.view_own` (either one; checked in the service, 403 `scope_denied` without both).
  GET: { requireAuth: true },
}

const querySchema = z.object({
  sectionId: z.uuid().optional().describe('Only this section’s groups'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(ATTENDANCE_STATS_MAX_PAGE_SIZE).default(ATTENDANCE_STATS_PAGE_SIZE),
})

export async function GET(request: Request): Promise<Response> {
  try {
    const params = new URL(request.url).searchParams
    const query = querySchema.parse({
      sectionId: params.get('sectionId') || undefined,
      page: params.get('page') ?? undefined,
      pageSize: params.get('pageSize') ?? undefined,
    })
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const list = await readGroupList(ctx, scope, query)
    return Response.json(list, { headers: { 'cache-control': 'private, no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.attendance_stats.groups')
  }
}

const responseSchema = z.object({
  items: z.array(
    z.object({
      groupId: z.uuid(),
      groupName: z.string(),
      sectionId: z.uuid(),
      sectionName: z.string(),
      thisMonth: periodSchema,
      season: periodSchema,
      unsettledCount: z.number().int().describe('Past planned trainings of the group’s season'),
    }),
  ),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
  totalPages: z.number().int(),
  sections: z.array(z.object({ id: z.uuid(), name: z.string() })).describe('The sections of the caller’s groups'),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Attendance of my groups',
  methods: {
    GET: {
      summary: 'The caller’s groups with this month, the season and the unsettled count',
      query: querySchema,
      description:
        'With `activities.reports.view` the club administrator lists every live, active group of the club and a coordinator the groups of their sections; with either report feature a coach lists the groups they coach (the reach of `GET /api/activities/attendance-stats/groups/{groupId}`). Sorted by section name, then group name. The numbers follow the group view’s counting rule. Errors: 403 `scope_denied` without either feature; 404 `report_group_not_found` for a `sectionId` that is unknown, of another club or outside the caller’s reach; 422 `attendance_stats_too_many_groups` (`field: sectionId`, with `sections` naming the caller’s sections) above 200 groups: pick a section.',
      responses: [{ status: 200, description: 'The groups', schema: responseSchema }],
      errors: [
        { status: 400, description: 'Validation failed', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'scope_denied', schema: errorSchema },
        { status: 404, description: 'report_group_not_found', schema: errorSchema },
        { status: 422, description: 'attendance_stats_too_many_groups', schema: errorSchema },
      ],
    },
  },
}
