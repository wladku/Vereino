// `PUT /api/activities/szsp/attendance-override` → `activities.szsp.attendance_override` (SZSP copy view spec REQ-SZ07,
// DD-SZ09, DD-SZ12; #1022): the section's coordinator or the club administrator sets one player's SZSP status at one
// school session, or clears it. Needs `activities.coach`; the command also needs `activities.reports.view` (a coach
// with `view_own` only is refused 403 `scope_denied`) and the coordinator or administrator grant on the session.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import type { SzspOverrideResult } from '../../../commands/szsp'
import { szspAttendanceOverrideSchema } from '../../../data/validators'
import { errorSchema } from '../../shared'

export const metadata = {
  PUT: { requireAuth: true, requireFeatures: ['activities.coach'] },
}

export async function PUT(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body: unknown = await request.json().catch(() => null)
    const commandBus = ctx.container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, SzspOverrideResult>('activities.szsp.attendance_override', {
      input: body,
      ctx,
    })
    return Response.json({
      occurrenceId: result.occurrenceId,
      personId: result.personId,
      status: result.status,
      updatedAt: result.updatedAt,
    })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.szsp.attendance_override')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Override a player’s SZSP attendance status',
  methods: {
    PUT: {
      summary: 'Set or clear one player’s SZSP status at a school session',
      description:
        'The section’s coordinator or the club administrator sets the SZSP status (`present`, `excused`, `absent`) the "Do SZSP" list shows for one player at one school session, or clears it with `null` so the status mapped from Vereino’s attendance shows again. `updatedAt` is the attendance row’s version (`attendanceUpdatedAt` of the list); the override changes it. Vereino’s own attendance (`actual`, `declared`) never changes. Only a player with an attendance row can be overridden. Audited and undoable.',
      requestBody: { contentType: 'application/json', schema: szspAttendanceOverrideSchema },
      responses: [
        {
          status: 200,
          description: 'The stored override and the row’s new version',
          schema: z.object({
            occurrenceId: z.string(),
            personId: z.string(),
            status: z.enum(['present', 'excused', 'absent']).nullable(),
            updatedAt: z.string(),
          }),
        },
      ],
      errors: [
        { status: 400, description: 'Validation failed', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        {
          status: 403,
          description: 'Missing activities.coach or activities.reports.view, scope_denied',
          schema: errorSchema,
        },
        {
          status: 404,
          description: 'szsp_session_not_found (outside the grant or no school session), szsp_attendance_not_found',
          schema: errorSchema,
        },
        { status: 409, description: 'optimistic_lock_conflict (the attendance changed since)', schema: errorSchema },
      ],
    },
  },
}
