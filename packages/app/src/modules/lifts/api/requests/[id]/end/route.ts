// `POST /api/lifts/requests/{id}/end` → `lifts.lifts.end` (parent lifts spec *API, Command, and Error Contracts*; #922): Ends an agreed lift: the driver drops the passengers (the request goes back to its guardian) or the guardian withdraws.
import { commandDoc, routeParam, runCommand, versionedBody, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['lifts.use'] },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(request, 'lifts.lifts.end', 'lifts.lifts.end', await routeParam(context, 'id'))
}

const bodySchema = versionedBody

export const openApi = commandDoc(
  'Lift',
  'Ends an agreed lift: the driver drops the passengers (the request goes back to its guardian) or the guardian withdraws.',
  bodySchema,
)
