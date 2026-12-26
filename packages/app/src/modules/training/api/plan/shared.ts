// Response schemas shared by the season plan routes (season plan and inspection pack spec phase 2; #2027).
import { z } from 'zod'

export const countsSchema = z.object({
  sessions: z.number().int().describe('Sessions that are not cancelled'),
  covered: z.number().int().describe('Of those, with an outline (own copy or series outline)'),
  missing: z.number().int(),
  cancelled: z.number().int(),
})

export const planWeekViewSchema = z.object({
  id: z.uuid(),
  theme: z.string(),
  goal: z.string(),
  note: z.string(),
  outline: z
    .object({ id: z.uuid(), topic: z.string() })
    .nullable()
    .describe('The linked outline; null without a link or once it is deleted'),
  updatedAt: z.string().describe('The lock token'),
})

export const planWeekWrittenSchema = z.object({
  id: z.uuid(),
  weekStart: z.string(),
  updatedAt: z.string(),
})
