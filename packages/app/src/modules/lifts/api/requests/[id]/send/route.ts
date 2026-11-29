// `POST /api/lifts/requests/{id}/send` → `lifts.requests.send` (parent lifts spec *API, Command, and Error Contracts*; #922): Sends a request that came back to its guardian to another driver (an offer) or to everyone (null).
import { z } from 'zod'
import { commandDoc, routeParam, runCommand, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['lifts.use'] },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(request, 'lifts.requests.send', 'lifts.requests.send', await routeParam(context, 'id'))
}

const bodySchema = z.object({ targetOfferId: z.uuid().nullable(), updatedAt: z.string() })

export const openApi = commandDoc(
  'Lift request',
  'Sends a request that came back to its guardian to another driver (an offer) or to everyone (null).',
  bodySchema,
)
