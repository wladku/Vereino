// `POST /api/lifts/requests/{id}/confirm` → `lifts.lifts.confirm` (parent lifts spec *API, Command, and Error Contracts*; #922): Confirms an agreed lift whose session or pickup changed; both sides confirm.
import { commandDoc, routeParam, runCommand, versionedBody, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['lifts.use'] },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(request, 'lifts.lifts.confirm', 'lifts.lifts.confirm', await routeParam(context, 'id'))
}

const bodySchema = versionedBody

export const openApi = commandDoc(
  'Lift',
  'Confirms an agreed lift whose session or pickup changed; both sides confirm.',
  bodySchema,
)
