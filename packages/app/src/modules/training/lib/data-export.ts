// The `training` part of the person data export (training outlines spec *Security* → *Export and anonymisation*,
// REQ-O04; person data export spec DD-X01; #1638): the outlines the subject authored in the club (header fields,
// parts and exercises; an image only as its attachment id, never the bytes) and the library terms they accepted. The
// library tenant's rows are never read. An outline copied from the library keeps its origin's credit, which may name
// another club's author: the export leaves that credit out (art. 15(4)) and says only that the outline is a copy.
// Pure: the rows are passed in.
import { OUTLINE_PARTS, type OutlineParts } from './outline'

/** The module id of the sections (the contributor is outside `DATA_EXPORT_CONTRIBUTOR_MODULES`, #1409). */
export const TRAINING_EXPORT_MODULE = 'training' as const
/** RoPA A16 — shared outline library, which names the outlines' authors and their terms (`docs/compliance/ropa.md`). */
export const TRAINING_EXPORT_ACTIVITY = 'A16' as const

export type OutlineExportSource = {
  id: string
  language: string
  topic: string
  goal: string
  specificGoals: string
  ageCategory: string
  durationMinutes: number
  playersCount: number | null
  equipment: string
  parts: OutlineParts
  sectionId: string | null
  groupId: string | null
  activityId: string | null
  occurrenceId: string | null
  sourceOutlineId: string | null
  originEntryId: string | null
  publishedEntryId: string | null
  publishedVisibility: string | null
  createdAt: Date
  updatedAt: Date
}

/**
 * The parts in template order; each exercise with its texts and its image's attachment id (no bytes). A part missing
 * from a stored row exports as empty.
 */
export function exportParts(parts: Partial<OutlineParts>) {
  return Object.fromEntries(
    OUTLINE_PARTS.map((part) => [
      part,
      (parts[part] ?? []).map((exercise) => ({
        name: exercise.name,
        minutes: exercise.minutes,
        organisation: exercise.organisation,
        coachingPoints: exercise.coachingPoints,
        imageAttachmentId: exercise.image?.attachmentId ?? null,
      })),
    ]),
  )
}

export function outlineExportRow(row: OutlineExportSource) {
  return {
    id: row.id,
    language: row.language,
    topic: row.topic,
    goal: row.goal,
    specificGoals: row.specificGoals,
    ageCategory: row.ageCategory,
    durationMinutes: row.durationMinutes,
    playersCount: row.playersCount,
    equipment: row.equipment,
    parts: exportParts(row.parts),
    sectionId: row.sectionId,
    groupId: row.groupId,
    activityId: row.activityId,
    occurrenceId: row.occurrenceId,
    sourceOutlineId: row.sourceOutlineId,
    copiedFromLibrary: row.originEntryId !== null,
    publishedVisibility: row.publishedEntryId !== null ? row.publishedVisibility : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export function authorTermsExportRow(row: { id: string; termsVersion: string; acceptedAt: Date }) {
  return { id: row.id, termsVersion: row.termsVersion, acceptedAt: row.acceptedAt.toISOString() }
}
