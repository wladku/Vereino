// `GET, PUT /api/activities/occurrences/{id}/squad` — `activities.coach` (match call-up spec *API, Command, and Error
// Contracts*, REQ-SQ01, TEST-SQ01, TEST-SQ04; phase 1, #1927; Q-SQ02 approved on PR #1886): the squad of a match,
// sparring or tournament session — read and sent by the people who check off its attendance (a coach of the group, the
// assigned coach, the section coordinator, the club administrator). A send replaces the whole squad against the
// version it replaces (`updatedAt`, null for a first send) and answers with the refreshed read.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import type { SquadSetResult } from '../../../../commands/squads'
import { squadSetBodySchema } from '../../../../data/validators'
import { readSquad } from '../../../../services/squad-read'
import { errorSchema, squadReadSchema } from '../../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['activities.coach'] },
  PUT: { requireAuth: true, requireFeatures: ['activities.coach'] },
}

const paramsSchema = z.object({ id: z.uuid() })
const noStore = { 'cache-control': 'private, no-store' }

export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = paramsSchema.parse(await context.params)
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const read = await readSquad(ctx, scope, id)
    if (!read) return Response.json({ error: 'Not found' }, { status: 404 })
    return Response.json(read, { headers: noStore })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.squads.read')
  }
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = paramsSchema.parse(await context.params)
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body: unknown = await request.json().catch(() => ({}))
    const commandBus = ctx.container.resolve<CommandBus>('commandBus')
    await commandBus.execute<unknown, SquadSetResult>('activities.squads.set', {
      input: { ...(typeof body === 'object' && body !== null ? body : {}), id },
      ctx,
    })
    const read = await readSquad(ctx, scope, id)
    if (!read) return Response.json({ error: 'Not found' }, { status: 404 })
    return Response.json(read, { headers: noStore })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.squads.set')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'The squad of a match, sparring or tournament session',
  methods: {
    GET: {
      summary: 'Read the squad',
      description:
        'The sent squad (its members still on the roster, when and by whom it was sent, its version) or `null` while none was sent — the whole group is then called up; `allowed` says whether the session takes a squad and `closed` whether it can no longer be changed (started or not planned).',
      responses: [{ status: 200, description: 'The squad', schema: squadReadSchema }],
      errors: [
        { status: 403, description: 'scope_denied (a coach of another group)', schema: errorSchema },
        { status: 404, description: 'Not found', schema: errorSchema },
      ],
    },
    PUT: {
      summary: 'Send or change the squad',
      description:
        'Replaces the squad with `personIds` (1–60 participants of the session’s group on its date). Send the version of the squad it replaces as `updatedAt` (`null` for a first send). Emits `activities.squad.sent` with the ids added and removed. Not undoable. Answers with the refreshed read.',
      requestBody: { contentType: 'application/json', schema: squadSetBodySchema },
      responses: [{ status: 200, description: 'The refreshed squad', schema: squadReadSchema }],
      errors: [
        { status: 400, description: 'Invalid input', schema: errorSchema },
        { status: 403, description: 'scope_denied (a coach of another group)', schema: errorSchema },
        { status: 404, description: 'Not found', schema: errorSchema },
        {
          status: 409,
          description:
            '`squad_closed` (the session started or is not planned), `squad_conflict` (a stale `updatedAt` or a concurrent first send; carries the current `squad`)',
          schema: errorSchema,
        },
        {
          status: 422,
          description:
            '`squad_not_allowed` (not a match, sparring or tournament), `squad_empty`, `squad_too_large`, `squad_person_not_candidate` (`field: personIds`, with `personIds`)',
          schema: errorSchema,
        },
      ],
    },
  },
}
