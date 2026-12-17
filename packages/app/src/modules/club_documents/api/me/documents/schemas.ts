// The member document view of `GET /api/club_documents/me/documents` and `/me/documents/{id}` (OpenAPI only).
import { z } from 'zod'

export const memberSubjectSchema = z.object({
  personId: z.uuid(),
  displayName: z.string().nullable(),
  relation: z.enum(['self', 'ward']),
  state: z.enum(['confirmed', 'missing']),
  canConfirm: z.boolean(),
  confirmation: z
    .object({
      id: z.uuid(),
      versionNumber: z.number().int(),
      confirmedAt: z.string(),
      confirmedByName: z.string().nullable(),
      channel: z.string(),
    })
    .nullable(),
})

export const memberDocumentSchema = z.object({
  id: z.uuid(),
  kind: z.string(),
  title: z.string(),
  scopeKind: z.string(),
  scopeName: z.string().nullable(),
  status: z.string(),
  validFrom: z.string().nullable(),
  validUntil: z.string().nullable(),
  asking: z.boolean(),
  awaiting: z.boolean(),
  currentVersion: z
    .object({
      id: z.uuid(),
      number: z.number().int(),
      title: z.string(),
      asksAgain: z.boolean(),
      changeReason: z.string().nullable(),
      publishedAt: z.string(),
      bodySha256: z.string(),
    })
    .nullable(),
  subjects: z.array(memberSubjectSchema),
})
