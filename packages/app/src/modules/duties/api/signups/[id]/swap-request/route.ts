// `POST /api/duties/signups/{id}/swap-request` → `duties.signups.request_swap` (volunteer duty spec REQ-VD11; phase 3,
// #1128): after the cut-off the volunteer asks for a replacement; the sign-up becomes `swap_requested` and still holds
// the place; the circle and the section's coordinators are told. Before the cut-off 409 `duties_before_cutoff`.
import { commandDoc, routeParam, runCommand, versionedBody, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['duties.use'] },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(
    request,
    'duties.signups.request_swap',
    'duties.signups.request_swap',
    await routeParam(context, 'id'),
    'duties_signup_not_found',
  )
}

export const openApi = commandDoc(
  'Duty swap request',
  'Asks for a replacement for the caller’s duty after the cut-off; the place stays held until someone takes over or the coordinator releases the volunteer. Before the cut-off 409 duties_before_cutoff.',
  versionedBody,
)
