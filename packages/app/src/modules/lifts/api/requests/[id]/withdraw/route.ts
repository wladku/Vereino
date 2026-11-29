// `POST /api/lifts/requests/{id}/withdraw` → `lifts.requests.withdraw` (parent lifts spec *API, Command, and Error Contracts*; #922): Withdraws a request (open, proposed or agreed); the requester or a consenting guardian of a passenger.
import { commandDoc, routeParam, runCommand, versionedBody, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['lifts.use'] },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(request, 'lifts.requests.withdraw', 'lifts.requests.withdraw', await routeParam(context, 'id'))
}

const bodySchema = versionedBody

export const openApi = commandDoc(
  'Lift request',
  'Withdraws a request (open, proposed or agreed); the requester or a consenting guardian of a passenger.',
  bodySchema,
)
