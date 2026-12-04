// `POST /api/duties/signups/{id}/release` → `duties.signups.release` (volunteer duty spec REQ-VD05; #1126): Releases a volunteer from their duty (a coordinator of the slot's section or the club administrator); the volunteer is told.
import { commandDoc, routeParam, runCommand, versionedBody, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['duties.coordinate'] },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(
    request,
    'duties.signups.release',
    'duties.signups.release',
    await routeParam(context, 'id'),
    'duties_signup_not_found',
  )
}

const bodySchema = versionedBody

export const openApi = commandDoc(
  'Duty release',
  "Releases a volunteer from their duty (a coordinator of the slot's section or the club administrator); the volunteer is told.",
  bodySchema,
)
