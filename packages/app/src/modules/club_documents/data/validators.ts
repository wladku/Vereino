// Input schemas of the `club_documents` commands and routes (participation declarations spec *API*; #1697). Business
// checks that need the database (scope ids in the club, status, current version) run in the commands.
import { z } from 'zod'
import { DOCUMENT_KINDS, NOTE_MAX, REASON_MAX, SCOPE_KINDS, TITLE_MAX } from '../lib/documents'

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

/** "Remind" (phase 2, #1698): the missing subjects of the document in the caller's reach, optionally of one group. */
export const remindSchema = z.object({
  id: z.uuid(),
  groupId: z.uuid().nullish(),
  personIds: z.array(z.uuid()).min(1).max(500).nullish(),
})

/** A paper confirmation recorded by staff (phase 2, REQ-PD09, #1698). */
export const paperSchema = z.object({
  id: z.uuid(),
  channel: z.literal('paper'),
  versionId: z.uuid(),
  subjectPersonIds: z.array(z.uuid()).min(1).max(10),
  confirmedOn: calendarDate,
  byPersonId: z.uuid().nullish(),
  note: z.string().trim().max(NOTE_MAX).nullish(),
})

/** "Copy for the next term" (phase 2, J-PD07, #1698). */
export const copyDocumentSchema = z.object({
  id: z.uuid(),
  title: z.string().trim().min(1).max(TITLE_MAX).nullish(),
  validFrom: calendarDate.nullish(),
  validUntil: calendarDate.nullish(),
})
