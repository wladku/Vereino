// The OpenAPI schemas the template routes share (volunteer duty spec REQ-VD09; phase 2, #1127).
import { z } from 'zod'

export const templateItemBody = z.object({
  name: z.string().min(1).max(60),
  capacity: z.number().int().min(1).max(20),
  startOffsetMinutes: z.number().int().min(-720).max(720).describe('Minutes from the session start (negative: before)'),
  durationMinutes: z.number().int().min(15).max(720),
  audience: z.enum(['group', 'section']),
  notes: z.string().max(300).nullable().optional(),
})

export const templateViewSchema = z.object({
  id: z.uuid(),
  sectionId: z.uuid(),
  sectionName: z.string().nullable(),
  name: z.string(),
  items: z.array(templateItemBody),
  people: z.number().int(),
  canEdit: z.boolean(),
  updatedAt: z.string(),
})
