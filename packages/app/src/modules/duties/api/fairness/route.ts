// `GET /api/duties/fairness` (volunteer duty spec REQ-VD15, J-VD05, S-D4, Q-VD07; phase 4, #1129): the families of a
// section with their duties done, upcoming, swapped and released in a period (default the current season, a from–to of
// at most 400 days otherwise), fewest done first, zero rows included. Only a coordinator of the section or the club
// administrator; `sectionId` defaults to the first section the caller coordinates.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { readFairness } from '../../services/fairness'
import { NO_STORE, UNAUTHORIZED, callerContext, dutiesOn, errorSchema } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['duties.coordinate'] },
}

const querySchema = z.object({
  sectionId: z.uuid().optional(),
  from: z.string().optional().describe('YYYY-MM-DD, with `to`'),
  to: z.string().optional().describe('YYYY-MM-DD, with `from`; at most 400 days after it'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(500).default(200),
})

export async function GET(request: Request): Promise<Response> {
  try {
    const caller = await callerContext(request)
    if (!caller) return UNAUTHORIZED()
    const on = await dutiesOn(caller)
    const parsed = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams))
    if (!parsed.success) {
      return Response.json({ error: 'Invalid query', details: parsed.error.issues }, { status: 400 })
    }
    const body = await readFairness(caller.ctx.container, caller.scope, caller.grants, on, {
      sectionId: parsed.data.sectionId ?? null,
      from: parsed.data.from,
      to: parsed.data.to,
      page: parsed.data.page,
      pageSize: parsed.data.pageSize,
    })
    return Response.json(body, { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, 'duties.fairness')
  }
}

const familySchema = z.object({
  familyLabel: z.string().describe("The family's last names"),
  members: z.array(z.string()).describe("Full names of the family's adults"),
  done: z.number().int(),
  upcoming: z.number().int(),
  swapped: z.number().int(),
  released: z.number().int(),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Duties',
  summary: 'Duty fairness',
  methods: {
    GET: {
      summary:
        "The section's families with their duties done, upcoming, swapped and released in the period, fewest done first.",
      query: querySchema,
      responses: [
        {
          status: 200,
          description: 'The families of the section',
          schema: z.object({
            items: z.array(familySchema),
            total: z.number().int(),
            page: z.number().int(),
            pageSize: z.number().int(),
            totalPages: z.number().int(),
            sectionId: z.uuid().nullable(),
            period: z.object({ from: z.string(), to: z.string() }),
            sections: z.array(z.object({ id: z.uuid(), name: z.string() })),
          }),
        },
      ],
      errors: [
        { status: 400, description: 'Invalid query, `duties_period_invalid`', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Without `duties.coordinate`', schema: errorSchema },
        {
          status: 404,
          description: '`duties_disabled`, `duties_section_not_found` (also for a section of another club)',
          schema: errorSchema,
        },
      ],
    },
  },
}
