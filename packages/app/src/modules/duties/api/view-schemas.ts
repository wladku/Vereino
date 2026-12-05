// The OpenAPI schemas of the duties views (volunteer duty spec M-D1, S-D1, REQ-VD11, REQ-VD14, REQ-VD16; #1126, #1128, #1129, #1130), shared by
// `GET /api/duties/occurrences/{id}` and `GET /api/duties/club-events/{id}`.
import { z } from 'zod'

const volunteerSchema = z.object({
  name: z.string().describe('"Anna K." for members, the full name for staff of the session'),
  mine: z.boolean(),
  status: z.string(),
  signupId: z.uuid().optional().describe('Staff only'),
  updatedAt: z.string().optional().describe('Staff only'),
})

export const slotSchema = z.object({
  id: z.uuid(),
  target: z.enum(['session', 'event']).describe('`event`: a slot on the club event as a whole (phase 5)'),
  name: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  capacity: z.number().int(),
  taken: z.number().int(),
  free: z.number().int(),
  audience: z.enum(['group', 'section', 'event']),
  notes: z.string().nullable(),
  status: z.enum(['open', 'cancelled']),
  closed: z.boolean(),
  canSignUp: z.boolean(),
  canEdit: z.boolean(),
  canCoordinate: z.boolean(),
  volunteers: z.array(volunteerSchema),
  mySignup: z
    .object({
      id: z.uuid(),
      status: z.string(),
      afterCutoff: z.boolean(),
      expiresAt: z.string().nullable().describe('When an assignment waiting for the answer lapses (phase 4)'),
      updatedAt: z.string(),
    })
    .nullable(),
  takeOver: z
    .object({ signupId: z.uuid(), updatedAt: z.string() })
    .nullable()
    .describe('A swap request the caller may take over (phase 3)'),
  updatedAt: z.string(),
})

export const clubEventRefSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  startAt: z.string().nullable(),
  endAt: z.string().nullable(),
  status: z.enum(['planned', 'cancelled']),
  canManage: z.boolean(),
})
