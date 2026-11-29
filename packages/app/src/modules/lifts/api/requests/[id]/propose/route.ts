// `POST /api/lifts/requests/{id}/propose` → `lifts.requests.propose` (parent lifts spec *API, Command, and Error Contracts*; #922): A driver proposes a lift to an open circle request, with an own open offer or a new one created in the same step.
import { z } from 'zod'
import { commandDoc, routeParam, runCommand, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['lifts.use'] },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(request, 'lifts.requests.propose', 'lifts.requests.propose', await routeParam(context, 'id'))
}

const bodySchema = z.object({
  offerId: z.uuid().optional(),
  newOffer: z
    .object({
      seats: z.number().int().min(1).max(8),
      pickupPlace: z.string().max(80),
      pickupTime: z.string(),
      note: z.string().max(200).nullable().optional(),
    })
    .optional(),
  updatedAt: z.string(),
})

export const openApi = commandDoc(
  'Lift request',
  'A driver proposes a lift to an open circle request, with an own open offer or a new one created in the same step.',
  bodySchema,
)
