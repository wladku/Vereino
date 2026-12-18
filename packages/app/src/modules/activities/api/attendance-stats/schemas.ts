// The shared response parts of the attendance statistics routes (E51, #1687, #1706): a period block and the unsettled
// list, so every route documents the same shape.
import { z } from 'zod'

export const periodSchema = z.object({
  from: z.string().describe('First club-zone day, YYYY-MM-DD'),
  to: z.string().describe('Last club-zone day counted, YYYY-MM-DD (at most today)'),
  counted: z.number().int().describe('Counted sessions: settled trainings with a coach’s mark inside the membership'),
  attended: z.number().int().describe('Of them present or late'),
  excused: z.number().int().describe('Of them excused absences (they lower the rate)'),
  ratePct: z
    .number()
    .int()
    .nullable()
    .describe('attended ÷ counted as a whole percent; null without a counted session'),
  excusedPct: z
    .number()
    .int()
    .nullable()
    .describe('excused ÷ counted as a whole percent; null without a counted session'),
})

export const unsettledSchema = z.object({
  total: z.number().int(),
  items: z.array(z.object({ occurrenceId: z.uuid(), groupId: z.uuid(), groupName: z.string(), startAt: z.string() })),
})
