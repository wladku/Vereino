// `PUT /api/activities/szsp/event-types/{id}` (SZSP copy view spec phase 2; owner decision on #1021): the club
// administrator edits an entry of the club's SZSP dictionary — label, parent, billable flag, kind, proposed topic,
// order — or deactivates and reactivates it (`activities.szsp_event_types.update`). Codes never change. Versioned: send
// the `updatedAt` read (or the platform optimistic-lock header); 409 when stale.
//
// `DELETE` (REQ-SZ12, SZ-AC-10; owner decision on #1639): deletes an unused entry for good
// (`activities.szsp_event_types.delete`); 409 `szsp_code_in_use` while a series or session stores the code or a subtype
// hangs under the type. The version comes in the body (`{ updatedAt }`), the `updatedAt` query parameter or the
// platform optimistic-lock header.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import type { SzspEventTypeCommandResult, SzspEventTypeDeleteResult } from '../../../../commands/szsp-dictionary'
import { szspEventTypeUpdateSchema } from '../../../../data/validators'
import { errorSchema, updateResponseSchema } from '../../../shared'

export const metadata = {
  PUT: { requireAuth: true, requireFeatures: ['activities.manage'] },
  DELETE: { requireAuth: true, requireFeatures: ['activities.manage'] },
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

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = paramsSchema.parse(await context.params)
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body: unknown = await request.json().catch(() => null)
    const fromBody = body && typeof body === 'object' ? (body as { updatedAt?: unknown }).updatedAt : undefined
    const fromQuery = new URL(request.url).searchParams.get('updatedAt')
    const updatedAt = typeof fromBody === 'string' ? fromBody : (fromQuery ?? undefined)
    const { result } = await ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, SzspEventTypeDeleteResult>('activities.szsp_event_types.delete', {
        input: updatedAt === undefined ? { id } : { id, updatedAt },
        ctx,
      })
    return Response.json({ ok: true, id: result.entity.id, actingRole: result.actingRole })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.szsp_event_types.delete')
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
    DELETE: {
      summary: 'Delete an unused SZSP event type or subtype',
      description:
        'Deletes the entry for good while no series or session of the club stores its code (as type or subtype, cancelled and past sessions included) and no subtype hangs under it; otherwise 409 `szsp_code_in_use` (deactivate it instead). Send the `updatedAt` read in the body, as the `updatedAt` query parameter or as the platform optimistic-lock header (409 `optimistic_lock_conflict` when stale). Club administrator only; an id of another club answers 404. Undoable: the undo puts the entry back.',
      requestBody: { contentType: 'application/json', schema: z.object({ updatedAt: z.string() }) },
      responses: [
        {
          status: 200,
          description: 'Deleted',
          schema: z.object({ ok: z.literal(true), id: z.uuid(), actingRole: z.string() }),
        },
      ],
      errors: [
        { status: 400, description: 'lock_token_required', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        {
          status: 403,
          description: 'Missing activities.manage, scope_denied (not the club administrator)',
          schema: errorSchema,
        },
        { status: 404, description: 'Not found (also an id of another club)', schema: errorSchema },
        { status: 409, description: 'optimistic_lock_conflict, szsp_code_in_use', schema: errorSchema },
      ],
    },
  },
}
