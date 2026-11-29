// `POST /api/lifts/offers/{id}/withdraw` → `lifts.offers.withdraw` (parent lifts spec *API, Command, and Error Contracts*; #922): Withdraws the caller’s open offer; agreed and addressed requests on it go back to their guardians.
import { commandDoc, routeParam, runCommand, versionedBody, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['lifts.use'] },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(request, 'lifts.offers.withdraw', 'lifts.offers.withdraw', await routeParam(context, 'id'))
}

const bodySchema = versionedBody

export const openApi = commandDoc(
  'Lift offer',
  'Withdraws the caller’s open offer; agreed and addressed requests on it go back to their guardians.',
  bodySchema,
)
