// `POST /api/duties/slots` → `duties.slots.create` (volunteer duty spec REQ-VD02; #1126): the session's coach or
// assistant, a coordinator of its section or the club administrator puts a duty slot on a planned session.
import { z } from 'zod'
import { commandDoc, runCommand } from '../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['duties.manage'] },
}

export async function POST(request: Request): Promise<Response> {
  return runCommand(request, 'duties.slots.create', 'duties.slots.create', null, 'duties_slot_not_found', 201)
}

const bodySchema = z.object({
  occurrenceId: z.uuid(),
  name: z.string().min(1).max(60),
  startsAt: z.string().optional().describe('Default: the session start; at most 12 h before it'),
  endsAt: z
    .string()
    .optional()
    .describe('Default: the session end; at most 12 h after it; a slot is at most 12 h long'),
  capacity: z.number().int().min(1).max(20),
  audience: z.enum(['group', 'section']).optional(),
  notes: z.string().max(300).nullable().optional(),
})

export const openApi = commandDoc(
  'Duty slots',
  'Puts a duty slot on a planned session (staff of the session only; others read it as unknown).',
  bodySchema,
  201,
)
