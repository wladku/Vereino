// `POST /api/lifts/requests/{id}/decline-proposal` → `lifts.requests.decline_proposal` (parent lifts spec *API, Command, and Error Contracts*; #922): The requester or a consenting guardian declines a proposal; the request is open to the circle again.
import { commandDoc, routeParam, runCommand, versionedBody, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['lifts.use'] },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(
    request,
    'lifts.requests.decline_proposal',
    'lifts.requests.decline_proposal',
    await routeParam(context, 'id'),
  )
}

const bodySchema = versionedBody

export const openApi = commandDoc(
  'Lift request',
  'The requester or a consenting guardian declines a proposal; the request is open to the circle again.',
  bodySchema,
)
