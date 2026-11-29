// `POST /api/lifts/requests/{id}/accept-proposal` → `lifts.requests.accept_proposal` (parent lifts spec *API, Command, and Error Contracts*; #922): The requester or a consenting guardian of a passenger accepts a driver’s proposal: the lift is agreed.
import { commandDoc, routeParam, runCommand, versionedBody, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['lifts.use'] },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(
    request,
    'lifts.requests.accept_proposal',
    'lifts.requests.accept_proposal',
    await routeParam(context, 'id'),
  )
}

const bodySchema = versionedBody

export const openApi = commandDoc(
  'Lift request',
  'The requester or a consenting guardian of a passenger accepts a driver’s proposal: the lift is agreed.',
  bodySchema,
)
