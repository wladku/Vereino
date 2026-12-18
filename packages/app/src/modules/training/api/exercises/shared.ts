// Shared schemas of the exercise library routes (exercise library spec *API, Command, and Error Contracts*; #1690).
import { z } from 'zod'

export const exerciseViewSchema = z.object({
  id: z.uuid(),
  visibility: z.enum(['own', 'club']),
  authorPersonId: z.uuid(),
  authorName: z.string().nullable(),
  mine: z.boolean().describe('The caller wrote it'),
  editable: z
    .boolean()
    .describe('The caller may change or delete it (its author, a coordinator of its section, the administrator)'),
  sectionId: z.uuid().nullable(),
  discipline: z.string(),
  language: z.string(),
  name: z.string(),
  minutes: z.number().int(),
  organisation: z.string(),
  coachingPoints: z.string(),
  imageUrl: z.string().nullable().describe('The authenticated image route'),
  parts: z.array(z.string()),
  ageCategories: z.array(z.string()),
  topics: z.array(z.string()),
  equipment: z.array(z.string()),
  playersMin: z.number().int().nullable(),
  playersMax: z.number().int().nullable(),
  credit: z.string().nullable().describe('The club the exercise was first written in, when it came from elsewhere'),
  sharing: z
    .object({
      enabled: z.boolean().describe('The library is configured on this instance'),
      maxVisibility: z.enum(['club', 'clubs', 'public']).describe('The club’s widest library level'),
      termsAccepted: z.boolean().describe('The caller accepted the library terms of the current version'),
      publication: z
        .object({
          sharedId: z.uuid(),
          visibility: z.enum(['clubs', 'public']),
          version: z.number().int(),
          status: z.enum(['listed', 'hidden_reported', 'removed']),
          stale: z.boolean().describe('The exercise changed after it was shared'),
        })
        .nullable(),
    })
    .nullable()
    .describe('Sharing in the library (exercise library phase 3); one exercise’s read only, null in lists'),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export const exerciseWrittenSchema = z.object({ id: z.uuid(), updatedAt: z.string() })
