// `GET /api/duties/slots/{id}/candidates` (volunteer duty spec REQ-VD14, J-VD04 — the picker of **Przypisz**; phase 4,
// #1129): the eligible adults of the slot's audience who are not on it, with full names, for the staff who manage the
// slot; `q` narrows by name. Anyone else, an unknown or another club's slot: 404.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { readCandidates } from '../../../../services/assignments'
import { dutiesErrors } from '../../../errors'
import {
  NO_STORE,
  UNAUTHORIZED,
  callerContext,
  dutiesOn,
  errorSchema,
  isUuid,
  routeParam,
  type RouteContext,
} from '../../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['duties.manage'] },
}

const querySchema = z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
})

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  try {
    const caller = await callerContext(request)
    if (!caller) return UNAUTHORIZED()
    const on = await dutiesOn(caller)
    const id = await routeParam(context, 'id')
    if (!isUuid(id)) return await dutiesErrors.throw('duties_slot_not_found')
    const parsed = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams))
    if (!parsed.success) {
      return Response.json({ error: 'Invalid query', details: parsed.error.issues }, { status: 400 })
    }
    const body = await readCandidates(caller.ctx, caller, on, id, {
      q: parsed.data.q ? parsed.data.q : null,
      page: parsed.data.page,
      pageSize: parsed.data.pageSize,
    })
    return Response.json(body, { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, 'duties.candidates')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Duties',
  summary: 'Duty assignment candidates',
  methods: {
    GET: {
      summary: 'The eligible people not on the slot, with full names, for the staff who manage it.',
      query: querySchema,
      responses: [
        {
          status: 200,
          description: 'One page of candidates, by last name',
          schema: z.object({
            items: z.array(
              z.object({
                personId: z.uuid(),
                fullName: z.string(),
                overlap: z.boolean().describe('Holds another duty at an overlapping time'),
              }),
            ),
            total: z.number().int(),
            page: z.number().int(),
            pageSize: z.number().int(),
            totalPages: z.number().int(),
          }),
        },
      ],
      errors: [
        { status: 400, description: 'Invalid query', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Without `duties.manage`', schema: errorSchema },
        {
          status: 404,
          description:
            '`duties_disabled`, `duties_slot_not_found` (also for a slot of another club or one the caller does not manage)',
          schema: errorSchema,
        },
        { status: 409, description: '`duties_slot_closed`', schema: errorSchema },
      ],
    },
  },
}
