// `GET, PUT /api/activities/occurrences/{id}/results` — the participant results of a competition (any-discipline spec
// REQ-AD08, REQ-AD09, *API, Command, and Error Contracts*; #1503). GET: the session's staff (the grants that check off
// attendance) read every result; a member reads only their own and their wards' results; a session the reader is not
// concerned by, or of another club, is 404 (D-034). PUT: `activities.occurrences.record_results` — the coach of the
// session replaces its results (a person left out loses their result), sending the session version in the platform
// optimistic-lock header. Results are never public, never ranked.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import type { ResultsCommandResult } from '../../../../commands/results'
import { competitionResultsBodySchema } from '../../../../data/validators'
import { readCompetitionResults } from '../../../../services/competition-results'
import { errorSchema } from '../../../shared'

export const metadata = {
  GET: { requireAuth: true },
  PUT: { requireAuth: true, requireFeatures: ['activities.coach'] },
}

const paramsSchema = z.object({ id: z.uuid() })
const noStore = { 'cache-control': 'private, no-store' }

const resultsReadSchema = z.object({
  readAs: z
    .enum(['staff', 'member'])
    .describe('`staff`: every result of the session; `member`: the reader’s own and the wards’ results only.'),
  occurrenceUpdatedAt: z.string().describe('The session version: the lock token of a save.'),
  items: z.array(
    z.object({
      personId: z.uuid(),
      personName: z.string().nullable(),
      place: z.number().int().nullable(),
      value: z.string().nullable(),
      updatedAt: z.string(),
    }),
  ),
})

export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = paramsSchema.parse(await context.params)
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const read = await readCompetitionResults(ctx, scope, id)
    if (!read) return Response.json({ error: 'Not found' }, { status: 404 })
    return Response.json(read, { headers: noStore })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.occurrences.results')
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
    await commandBus.execute<unknown, ResultsCommandResult>('activities.occurrences.record_results', {
      input: { ...(typeof body === 'object' && body !== null ? body : {}), id },
      ctx,
    })
    const read = await readCompetitionResults(ctx, scope, id)
    if (!read) return Response.json({ error: 'Not found' }, { status: 404 })
    return Response.json(read, { headers: noStore })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.occurrences.record_results')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'The participant results of a competition',
  methods: {
    GET: {
      summary: 'Read the results of a session',
      description:
        'The session’s staff (its assigned coach, a coach of its group, the coordinator of its section, the club administrator) read every result; any other reader only their own and their wards’ results. A session the reader is not concerned by answers 404. Never public; nothing is ranked or aggregated.',
      responses: [{ status: 200, description: 'The results', schema: resultsReadSchema }],
      errors: [{ status: 404, description: 'Not found', schema: errorSchema }],
    },
    PUT: {
      summary: 'Record, change or clear the results of a competition session',
      description:
        'Replaces the session’s results: `items` holds one row per person with a `place` (1–999) and/or a `value` (up to 40 characters, such as a time); a person left out loses their result, an empty list clears them all. Only people on the session’s list, only for a competition, once it started (also after it is closed). Send the session version (`occurrenceUpdatedAt`) in the platform optimistic-lock header. Answers with the refreshed results.',
      requestBody: { contentType: 'application/json', schema: competitionResultsBodySchema },
      responses: [{ status: 200, description: 'The refreshed results', schema: resultsReadSchema }],
      errors: [
        { status: 400, description: 'Invalid input (one row per person), `lock_token_required`', schema: errorSchema },
        {
          status: 403,
          description: 'scope_denied (not the session’s coach or a coach of the group)',
          schema: errorSchema,
        },
        { status: 404, description: 'Not found', schema: errorSchema },
        {
          status: 409,
          description:
            '`score_before_start`, `occurrence_not_planned` (cancelled), `optimistic_lock_conflict` (a stale version)',
          schema: errorSchema,
        },
        {
          status: 422,
          description: '`result_not_applicable` (not a competition), `result_person_not_in_session`, `result_empty`',
          schema: errorSchema,
        },
      ],
    },
  },
}
