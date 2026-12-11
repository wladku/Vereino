// `GET, POST /api/activities/absence-notices` (absence notices spec *API, Command, and Error Contracts*; D-059; phase 1,
// #1420): the notices the caller may see — one person's, a group's, or the own and the wards' (all for the club
// administrator) — never with the note; and a new notice, applied to every covered session in the same transaction
// (`activities.absence_notice.create`). The feature gate is `activities.attendance.declare` (every member and staff
// role holds it); the record scope decides whose notices they are.
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import type { AbsenceNoticeCommandResult } from '../../commands/absence-notices'
import { absenceNoticeCreateSchema, absenceNoticeListQuerySchema } from '../../data/validators'
import { listAbsenceNotices } from '../../services/absence-notices'
import { absenceNoticePageSchema, absenceNoticeWriteResultSchema, errorSchema } from '../shared'
import { absenceNoticeWriteResult } from './write-result'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['activities.attendance.declare'] },
  POST: { requireAuth: true, requireFeatures: ['activities.attendance.declare'] },
}

const noStore = { 'cache-control': 'private, no-store' }

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const query = absenceNoticeListQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams))
    return Response.json(await listAbsenceNotices(ctx, scope, query), { headers: noStore })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.absence_notice.list')
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body: unknown = await request.json().catch(() => ({}))
    const commandBus = ctx.container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, AbsenceNoticeCommandResult>(
      'activities.absence_notice.create',
      { input: body, ctx },
    )
    return Response.json(absenceNoticeWriteResult(result), { status: 201 })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.absence_notice.create')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Absence notices',
  methods: {
    GET: {
      summary: 'List absence notices',
      description:
        '`personId`: one person’s notices (the person, a guardian, staff of one of the person’s groups). `groupId`: the notices of the group’s participants (its coach, the section’s coordinator, the administrator). Neither: the caller’s own and the wards’ notices (every notice for the administrator). `family=true` (without `personId` and `groupId`): only the caller’s own and the wards’ notices, also for the administrator. `open=true` keeps active notices not past their end; a group’s open notices come injuries first, then illness, then other. Each item counts the planned sessions of the next 14 days it covers. Never the note.',
      query: absenceNoticeListQuerySchema,
      responses: [{ status: 200, description: 'A page of notices', schema: absenceNoticePageSchema }],
      errors: [
        { status: 400, description: 'Validation failed', schema: errorSchema },
        { status: 403, description: 'scope_denied', schema: errorSchema },
        { status: 404, description: 'Unknown person or group', schema: errorSchema },
      ],
    },
    POST: {
      summary: 'Report an absence',
      description:
        'For one session (`occurrenceId`), a range of days (`startsOn`…`endsOn`, at most 180 days) or until further notice (`startsOn`, optional `expectedReturnOn`), from today on. Every covered session — planned, not started, of a group the person takes part in — gets the person’s "no" declaration linked to the notice; a session already started is skipped. A ward reporting for themself follows the club’s declaration policy per session. At most 20 notices of one person a day.',
      requestBody: { contentType: 'application/json', schema: absenceNoticeCreateSchema },
      responses: [{ status: 201, description: 'The notice', schema: absenceNoticeWriteResultSchema }],
      errors: [
        { status: 400, description: 'Validation failed', schema: errorSchema },
        { status: 403, description: 'scope_denied', schema: errorSchema },
        { status: 404, description: 'Unknown person or session', schema: errorSchema },
        {
          status: 422,
          description:
            'activities_absence_notice_invalid_range, activities_absence_notice_past_start, activities_absence_notice_note_too_long, declaration_not_participant',
          schema: errorSchema,
        },
        { status: 429, description: 'activities_absence_notice_rate_limited', schema: errorSchema },
      ],
    },
  },
}
