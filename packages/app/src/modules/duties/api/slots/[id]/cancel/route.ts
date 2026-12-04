// `POST /api/duties/slots/{id}/cancel` → `duties.slots.cancel` (volunteer duty spec REQ-VD02; #1126): Cancels an open duty slot; every active sign-up ends as cancelled and its volunteer is told.
import { commandDoc, routeParam, runCommand, versionedBody, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['duties.manage'] },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(
    request,
    'duties.slots.cancel',
    'duties.slots.cancel',
    await routeParam(context, 'id'),
    'duties_slot_not_found',
  )
}

const bodySchema = versionedBody

export const openApi = commandDoc(
  'Duty slot cancellation',
  'Cancels an open duty slot; every active sign-up ends as cancelled and its volunteer is told.',
  bodySchema,
)
