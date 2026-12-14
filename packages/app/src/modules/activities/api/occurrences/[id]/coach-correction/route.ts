// `GET, POST /api/activities/occurrences/{id}/coach-correction` (coach substitutions spec REQ-CS06, DD-CS08, BR-CS6,
// J-CS03; #1582), for the coordinator of the session's section and the club administrator:
// - `GET` — the coaches a closed session's coach can be corrected to (an active coach role or a coach / assistant
//   membership on the session date, by last name, without the current coach), each with the overlapping planned or done
//   session that keeps them busy, so the sheet disables them with "Busy: {session}";
// - `POST` — `activities.occurrences.correct_coach`: records who really led the closed session with a required reason
//   (a `coach_corrected` entry), while the session's month is the club's current or previous one. Send the lock token
//   in the platform optimistic-lock header.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import {
  assertInScope,
  commandContextForRequest,
  errorResponse,
  scopeContract,
  trustedScopeOf,
} from '@/modules/foundation'
import { PLAN_KINDS } from '../../../../commands/shared'
import type { SubstitutionCommandResult } from '../../../../commands/substitutions'
import { occurrenceCorrectCoachSchema } from '../../../../data/validators'
import { findOccurrence } from '../../../../services/read'
import { substituteOptionsFor } from '../../../../services/substitutions'
import { conflictErrorSchema, errorSchema } from '../../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['activities.manage'] },
  POST: { requireAuth: true, requireFeatures: ['activities.manage'] },
}

const paramsSchema = z.object({ id: z.uuid() })

const optionsSchema = z.object({
  currentCoachPersonId: z.string().nullable(),
  items: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      busy: z
        .object({ occurrenceId: z.uuid(), activityName: z.string().nullable(), startAt: z.string() })
        .nullable()
        .describe('The overlapping planned or done session the coach led or leads at that time, or null when free.'),
    }),
  ),
})

const correctResponseSchema = z.object({
  ok: z.literal(true),
  id: z.uuid(),
  coachPersonId: z.uuid(),
  kind: z.literal('coach_corrected'),
  substitutionEntryId: z.uuid(),
  updatedAt: z.string(),
  actingRole: z.string(),
})

export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = paramsSchema.parse(await context.params)
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const row = await findOccurrence(ctx.container, scope, id)
    if (!row) return Response.json({ error: 'Not found' }, { status: 404 })
    await assertInScope(await scopeContract.resolve(ctx), PLAN_KINDS, {
      id: row.id,
      tenantId: row.tenantId,
      organizationId: row.organizationId,
      sectionId: row.sectionId,
      groupId: row.groupId,
    })
    return Response.json({
      currentCoachPersonId: row.coachPersonId ?? null,
      items: await substituteOptionsFor(ctx.container, scope, row, 'correct'),
    })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.occurrences.correction_options')
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = paramsSchema.parse(await context.params)
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body: unknown = await request.json().catch(() => ({}))
    const commandBus = ctx.container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, SubstitutionCommandResult>(
      'activities.occurrences.correct_coach',
      { input: { ...(typeof body === 'object' && body !== null ? body : {}), id }, ctx },
    )
    return Response.json({
      ok: true,
      id: result.entity.id,
      coachPersonId: result.newCoachPersonId,
      kind: result.kind,
      substitutionEntryId: result.entryId,
      updatedAt: result.entity.updatedAt.toISOString(),
      actingRole: result.actingRole,
    })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.occurrences.correct_coach')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Closed session coach: correction options and correction',
  methods: {
    GET: {
      summary: 'List the coaches a closed session can be credited to',
      description:
        'The persons with an active `coach` role assignment or an active `coach` / `assistant` group membership on the session date, sorted by last name, without the current coach; each carries the overlapping planned or done session that keeps them busy (`busy`), or null when free.',
      responses: [{ status: 200, description: 'The correction options', schema: optionsSchema }],
      errors: [
        { status: 403, description: 'scope_denied', schema: errorSchema },
        { status: 404, description: 'Not found', schema: errorSchema },
      ],
    },
    POST: {
      summary: 'Correct the coach of a closed session',
      description:
        'Records the coach who really led a done session whose date lies in the club’s current or previous month: sets the session’s coach, records a `coach_corrected` substitution entry with the required reason (3–200 characters, stored encrypted) and leaves the attendance as it is. The units report then credits the corrected coach. The coordinator of the session’s section or the club administrator. Send the lock token in the platform optimistic-lock header (400 `lock_token_required` without it).',
      requestBody: { contentType: 'application/json', schema: occurrenceCorrectCoachSchema.omit({ id: true }) },
      responses: [{ status: 200, description: 'The session with its corrected coach', schema: correctResponseSchema }],
      errors: [
        {
          status: 400,
          description: 'Invalid input (a reason shorter than 3 characters), `lock_token_required`',
          schema: errorSchema,
        },
        { status: 403, description: 'scope_denied', schema: errorSchema },
        { status: 404, description: 'Not found', schema: errorSchema },
        {
          status: 409,
          description:
            '`occurrence_coach_conflict` with `conflicts` (the coach led or leads another session at that time), `optimistic_lock_conflict`',
          schema: conflictErrorSchema,
        },
        {
          status: 422,
          description:
            '`correction_not_done` (the session is not done), `correction_window_closed` (its month is neither the current nor the previous one), `coach_not_candidate` (not a coach of the club on the session date), `occurrence_coach_unchanged`',
          schema: errorSchema,
        },
      ],
    },
  },
}
