// Input schemas of the `club_documents` commands and routes (participation declarations spec *API*; #1697). Business
// checks that need the database (scope ids in the club, status, current version) run in the commands.
import { z } from 'zod'
import { DOCUMENT_KINDS, REASON_MAX, SCOPE_KINDS, TITLE_MAX } from '../lib/documents'

const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
/** The raw text a client sends; trimmed and normalised by the command (`normalizeBody`), ≤ 20 000 after that. */
const body = z.string().max(40_000)
const lockToken = z.string().min(1)

export const createDocumentSchema = z.object({
  kind: z.enum(DOCUMENT_KINDS),
  title: z.string().trim().min(1).max(TITLE_MAX),
  scopeKind: z.enum(SCOPE_KINDS),
  sectionId: z.uuid().nullish(),
  groupId: z.uuid().nullish(),
  validFrom: calendarDate.nullish(),
  validUntil: calendarDate.nullish(),
  draftBody: body.nullish(),
})

export const updateDocumentSchema = z.object({
  id: z.uuid(),
  updatedAt: lockToken,
  kind: z.enum(DOCUMENT_KINDS).optional(),
  title: z.string().trim().min(1).max(TITLE_MAX).optional(),
  scopeKind: z.enum(SCOPE_KINDS).optional(),
  sectionId: z.uuid().nullish(),
  groupId: z.uuid().nullish(),
  validFrom: calendarDate.nullish(),
  validUntil: calendarDate.nullish(),
  draftBody: body.nullish(),
})

export const publishDocumentSchema = z.object({
  id: z.uuid(),
  updatedAt: lockToken,
  asksAgain: z.boolean().default(true),
  changeReason: z.string().trim().max(REASON_MAX).nullish(),
})

export const versionedDocumentSchema = z.object({ id: z.uuid(), updatedAt: lockToken })

export const confirmSchema = z.object({
  id: z.uuid(),
  versionId: z.uuid(),
  subjectPersonIds: z.array(z.uuid()).min(1).max(10),
})
