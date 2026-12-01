// `GET /api/lifts/transport/counts?occurrenceIds=a,b,…` (parent lifts spec REQ-LF15; #923): the "Without a lift"
// counts of up to 100 sessions for the staff session list, one batch per list. A session that is unknown, of another
// club, outside the caller's grants, cancelled or already over is left out of `items`. 404 while lifts are off; 403
// without `lifts.transport.view`.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { MAX_COUNT_IDS } from '../../../lib/rules'
import { assertLiftsOn } from '../../../services/session'
import { readTransportCounts } from '../../../services/transport'
import { UNAUTHORIZED, errorSchema, memberContext } from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['lifts.transport.view'] },
}

const querySchema = z.object({
  occurrenceIds: z
    .string()
    .transform((value) => [
      ...new Set(
        value
          .split(',')
          .map((id) => id.trim())
          .filter(Boolean),
      ),
    ])
    .pipe(z.array(z.uuid()).min(1).max(MAX_COUNT_IDS)),
})

export async function GET(request: Request): Promise<Response> {
  try {
    const member = await memberContext(request)
    if (!member) return UNAUTHORIZED()
    await assertLiftsOn(member.ctx.container, member.scope)
    const query = querySchema.parse(Object.fromEntries(new URL(request.url).searchParams))
    const items = await readTransportCounts(member.ctx.container, member.scope, member.grants, query.occurrenceIds)
    return Response.json({ items }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'lifts.transport.counts')
  }
}

const countsSchema = z.object({
  items: z.array(
    z.object({
      occurrenceId: z.uuid(),
      withoutLift: z.object({
        to: z.number().int(),
        from: z.number().int(),
        children: z.number().int().describe('Present children without a lift in at least one direction'),
      }),
      unanswered: z
        .number()
        .int()
        .describe('Children who have not answered a session that needs a confirmation (#974)'),
    }),
  ),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Lifts',
  summary: 'Without-a-lift counts (staff)',
  methods: {
    GET: {
      summary: 'The "Without a lift" counts of the upcoming sessions among `occurrenceIds` (at most 100).',
      query: querySchema,
      responses: [{ status: 200, description: 'The counts', schema: countsSchema }],
      errors: [
        { status: 400, description: 'Invalid `occurrenceIds`', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Without `lifts.transport.view`', schema: errorSchema },
        { status: 404, description: '`lifts_disabled`', schema: errorSchema },
      ],
    },
  },
}
