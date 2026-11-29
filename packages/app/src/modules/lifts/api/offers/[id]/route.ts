// `PUT /api/lifts/offers/{id}` → `lifts.offers.update` (parent lifts spec REQ-LF03; #922): the driver edits their open
// offer — seats (never below the seats taken), pickup place, time and note. A new place or time asks each agreed
// guardian to confirm. The body carries `updatedAt` (409 `optimistic_lock_conflict` when stale).
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { COMMON_ERRORS, commandResultSchema, routeParam, runCommand, type RouteContext } from '../../shared'

export const metadata = {
  PUT: { requireAuth: true, requireFeatures: ['lifts.use'] },
}

export async function PUT(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(request, 'lifts.offers.update', 'lifts.offers.update', await routeParam(context, 'id'))
}

const bodySchema = z.object({
  seats: z.number().int().min(1).max(8).optional(),
  pickupPlace: z.string().max(80).optional(),
  pickupTime: z.string().optional(),
  note: z.string().max(200).nullable().optional(),
  updatedAt: z.string(),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Lifts',
  summary: 'Lift offer',
  methods: {
    PUT: {
      summary: 'Edits the caller’s open offer; seats never go below the seats taken (409 `lifts_seats_below_taken`).',
      requestBody: { contentType: 'application/json', schema: bodySchema },
      responses: [{ status: 200, description: 'Updated', schema: commandResultSchema }],
      errors: COMMON_ERRORS,
    },
  },
}
