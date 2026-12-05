// `POST /api/duties/signups/{id}/decline` → `duties.signups.decline` (volunteer duty spec REQ-VD14; phase 4, #1129): the assigned person
// declines the duty they were assigned (`declined`, the place freed); the staff member who assigned it is told. 409 `duties_assignment_expired` after the deadline, `duties_invalid_transition` once answered.
import { commandDoc, routeParam, runCommand, versionedBody, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['duties.use'] },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(
    request,
    'duties.signups.decline',
    'duties.signups.decline',
    await routeParam(context, 'id'),
    'duties_signup_not_found',
  )
}

export const openApi = commandDoc(
  'Duty assignment declined',
  'The assigned person declines the duty they were assigned (`declined`, the place freed); the staff member who assigned it is told. 409 duties_assignment_expired after the deadline, duties_invalid_transition once answered.',
  versionedBody,
)
