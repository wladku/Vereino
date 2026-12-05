// `POST /api/duties/signups/{id}/withdraw` → `duties.signups.withdraw` (volunteer duty spec REQ-VD05; #1126): Withdraws the caller from their duty before the cut-off; after it 409 duties_after_cutoff (a move lifts the cut-off).
import { commandDoc, routeParam, runCommand, versionedBody, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['duties.use'] },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(
    request,
    'duties.signups.withdraw',
    'duties.signups.withdraw',
    await routeParam(context, 'id'),
    'duties_signup_not_found',
  )
}

const bodySchema = versionedBody

export const openApi = commandDoc(
  'Duty withdrawal',
  'Withdraws the caller from their duty before the cut-off; after it 409 duties_after_cutoff (a move lifts the cut-off).',
  bodySchema,
)
