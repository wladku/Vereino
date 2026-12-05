// `POST /api/duties/slots/{id}/sign-up` → `duties.signups.create` (volunteer duty spec REQ-VD04; #1126): Signs the caller up for the slot with one tap (eligible people only; never above the capacity, no duplicates, no overlapping duties).
import { z } from 'zod'
import { commandDoc, routeParam, runCommand, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['duties.use'] },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(
    request,
    'duties.signups.create',
    'duties.signups.create',
    await routeParam(context, 'id'),
    'duties_slot_not_found',
    201,
  )
}

const bodySchema = z.object({})

export const openApi = commandDoc(
  'Duty sign-up',
  'Signs the caller up for the slot with one tap (eligible people only; never above the capacity, no duplicates, no overlapping duties).',
  bodySchema,
  201,
)
