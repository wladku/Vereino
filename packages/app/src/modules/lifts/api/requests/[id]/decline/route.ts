// `POST /api/lifts/requests/{id}/decline` → `lifts.requests.decline` (parent lifts spec *API, Command, and Error Contracts*; #922): The driver of the addressed offer declines; the request goes back to its guardian.
import { commandDoc, routeParam, runCommand, versionedBody, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['lifts.use'] },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(request, 'lifts.requests.decline', 'lifts.requests.decline', await routeParam(context, 'id'))
}

const bodySchema = versionedBody

export const openApi = commandDoc(
  'Lift request',
  'The driver of the addressed offer declines; the request goes back to its guardian.',
  bodySchema,
)
