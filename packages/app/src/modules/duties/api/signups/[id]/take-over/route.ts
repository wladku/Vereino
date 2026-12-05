// `POST /api/duties/signups/{id}/take-over` → `duties.signups.take_over` (volunteer duty spec REQ-VD11; phase 3, #1128):
// an eligible person not on the slot takes over a swap request in one step — a new `confirmed` sign-up (201), the
// request ends as `swapped`; the volunteer replaced and the coordinators are told. A second take-over answers 409.
import { commandDoc, routeParam, runCommand, versionedBody, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['duties.use'] },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(
    request,
    'duties.signups.take_over',
    'duties.signups.take_over',
    await routeParam(context, 'id'),
    'duties_signup_not_found',
    201,
  )
}

export const openApi = commandDoc(
  'Duty take-over',
  'Takes over a duty whose volunteer asked for a swap (the caller must be eligible and not on the slot); answers the new sign-up. 409 duties_invalid_transition when it was taken over already, duties_already_signed_up, duties_overlap.',
  versionedBody,
  201,
)
