// `PUT /api/duties/slots/{id}` → `duties.slots.update` (volunteer duty spec REQ-VD02; #1126): edits an open slot — the
// number of people never below the sign-ups, an audience never narrowed past a volunteer, a new window tells the
// volunteers and lifts the cut-off as a move.
import { z } from 'zod'
import { commandDoc, routeParam, runCommand, type RouteContext } from '../../shared'

export const metadata = {
  PUT: { requireAuth: true, requireFeatures: ['duties.manage'] },
}

export async function PUT(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(
    request,
    'duties.slots.update',
    'duties.slots.update',
    await routeParam(context, 'id'),
    'duties_slot_not_found',
  )
}

const bodySchema = z.object({
  name: z.string().min(1).max(60).optional(),
  startsAt: z.string().optional(),
  endsAt: z.string().optional(),
  capacity: z.number().int().min(1).max(20).optional(),
  audience: z.enum(['group', 'section']).optional(),
  notes: z.string().max(300).nullable().optional(),
  updatedAt: z.string(),
})

export const openApi = commandDoc(
  'Duty slot',
  'Edits an open duty slot of a session the caller is staff of.',
  bodySchema,
  200,
  'PUT',
)
