// `POST /api/duties/signups/{id}/accept` → `duties.signups.accept` (volunteer duty spec REQ-VD14; phase 4, #1129): the assigned person
// accepts the duty they were assigned (`confirmed`); the staff member who assigned it is told. 409 `duties_assignment_expired` after the deadline, `duties_invalid_transition` once answered.
import { commandDoc, routeParam, runCommand, versionedBody, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['duties.use'] },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(
    request,
    'duties.signups.accept',
    'duties.signups.accept',
    await routeParam(context, 'id'),
    'duties_signup_not_found',
  )
}

export const openApi = commandDoc(
  'Duty assignment accepted',
  'The assigned person accepts the duty they were assigned (`confirmed`); the staff member who assigned it is told. 409 duties_assignment_expired after the deadline, duties_invalid_transition once answered.',
  versionedBody,
)
