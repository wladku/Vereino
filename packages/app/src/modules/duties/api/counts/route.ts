// `GET /api/duties/counts?occurrenceIds=…` (volunteer duty spec REQ-VD13, the staff session list's row badge "Dyżury: N
// wolnych miejsc"; phase 3, #1128): the free places of the open, not yet started slots of up to 100 sessions, one batch
// per list. A session the caller does not manage, of another club or without open slots is left out.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { readFreePlaceCounts } from '../../services/open'
import { NO_STORE, UNAUTHORIZED, callerContext, dutiesOn, errorSchema } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['duties.manage'] },
}

const COUNTS_MAX_OCCURRENCES = 100

const querySchema = z.object({
  occurrenceIds: z
    .string()
    .default('')
    .transform((value) => [
      ...new Set(
        value
          .split(',')
          .map((id) => id.trim())
          .filter(Boolean),
      ),
    ])
    .pipe(z.array(z.uuid()).max(COUNTS_MAX_OCCURRENCES)),
})

export async function GET(request: Request): Promise<Response> {
  try {
    const caller = await callerContext(request)
    if (!caller) return UNAUTHORIZED()
    await dutiesOn(caller)
    const parsed = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams))
    if (!parsed.success) {
      return Response.json({ error: 'Invalid query', details: parsed.error.issues }, { status: 400 })
    }
    const body = await readFreePlaceCounts(
      caller.ctx.container,
      caller.scope,
      caller.grants,
      caller.personId,
      parsed.data.occurrenceIds,
    )
    return Response.json(body, { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, 'duties.counts')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Duties',
  summary: 'Free duty places per session',
  methods: {
    GET: {
      summary: 'The free places of the open duty slots of up to 100 sessions the caller manages (the row badge).',
      query: z.object({ occurrenceIds: z.string().describe('Comma-separated session ids (at most 100)') }),
      responses: [
        {
          status: 200,
          description: 'Free places per session',
          schema: z.object({
            items: z.array(z.object({ occurrenceId: z.uuid(), freePlaces: z.number().int() })),
          }),
        },
      ],
      errors: [
        { status: 400, description: 'Invalid query (an id that is no UUID, more than 100 ids)', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Without `duties.manage`', schema: errorSchema },
        { status: 404, description: '`duties_disabled`', schema: errorSchema },
      ],
    },
  },
}
