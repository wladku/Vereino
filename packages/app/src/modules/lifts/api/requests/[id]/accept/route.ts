// `POST /api/lifts/requests/{id}/accept` → `lifts.requests.accept` (parent lifts spec *API, Command, and Error Contracts*; #922): The driver of the addressed offer accepts the request: the lift is agreed when every passenger has a free seat.
import { commandDoc, routeParam, runCommand, versionedBody, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['lifts.use'] },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(request, 'lifts.requests.accept', 'lifts.requests.accept', await routeParam(context, 'id'))
}

const bodySchema = versionedBody

export const openApi = commandDoc(
  'Lift request',
  'The driver of the addressed offer accepts the request: the lift is agreed when every passenger has a free seat.',
  bodySchema,
)
