// `PUT /api/activities/szsp/event-types/{id}` (SZSP copy view spec phase 2; owner decision on #1021): the club
// administrator edits an entry of the club's SZSP dictionary — label, parent, billable flag, kind, proposed topic,
// order — or deactivates and reactivates it (`activities.szsp_event_types.update`). Entries are never deleted and
// codes never change. Versioned: send the `updatedAt` read (or the platform optimistic-lock header); 409 when stale.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import type { SzspEventTypeCommandResult } from '../../../../commands/szsp-dictionary'
import { szspEventTypeUpdateSchema } from '../../../../data/validators'
import { errorSchema, updateResponseSchema } from '../../../shared'

export const metadata = {
  PUT: { requireAuth: true, requireFeatures: ['activities.manage'] },
}

const paramsSchema = z.object({ id: z.uuid() })

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = paramsSchema.parse(await context.params)
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body: unknown = await request.json().catch(() => null)
    const input = body && typeof body === 'object' ? { ...(body as Record<string, unknown>), id } : { id }
    const commandBus = ctx.container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, SzspEventTypeCommandResult>(
      'activities.szsp_event_types.update',
      { input, ctx },
    )
    return Response.json({
      ok: true,
      id: result.entity.id,
      updatedAt: result.entity.updatedAt.toISOString(),
      actingRole: result.actingRole,
    })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.szsp_event_types.update')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Edit an SZSP event type or subtype',
  methods: {
    PUT: {
      summary: 'Edit or deactivate an SZSP event type or subtype',
      description:
        'The club administrator edits the entry’s `label`, `parentCode` (an existing type; a type with subtypes stays a type), `billable`, `kind`, `topic` and `position`, or sets `isActive`. A deactivated entry stays on the series and sessions that store it and is no longer offered. `updatedAt` is the version read (409 `optimistic_lock_conflict` when stale). An id of another club answers 404. Undoable.',
      requestBody: { contentType: 'application/json', schema: szspEventTypeUpdateSchema.omit({ id: true }) },
      responses: [{ status: 200, description: 'Updated', schema: updateResponseSchema }],
      errors: [
        {
          status: 400,
          description: 'szsp_entry_parent_invalid, lock_token_required, validation failed',
          schema: errorSchema,
        },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        {
          status: 403,
          description: 'Missing activities.manage, scope_denied (not the club administrator)',
          schema: errorSchema,
        },
        { status: 404, description: 'Not found (also an id of another club)', schema: errorSchema },
        { status: 409, description: 'optimistic_lock_conflict', schema: errorSchema },
      ],
    },
  },
}
