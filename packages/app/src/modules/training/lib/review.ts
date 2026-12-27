// The coordinator's review of an outline (season plan and inspection pack spec phase 3, *Outline review*, *Editing a
// session outline*, design choices 2, 3 and 5; #2028). Pure: the statuses, the input of the two commands, the moves of
// the state machine and the filter of the review list. Informational only: nothing here is read by a session,
// attendance or the 72-hour lock.
import { z } from 'zod'
import type { TrainingErrorCode } from './error-codes'

export const OUTLINE_REVIEW_STATUSES = ['draft', 'submitted', 'approved', 'returned'] as const
export type OutlineReviewStatus = (typeof OUTLINE_REVIEW_STATUSES)[number]

export const REVIEW_DECISIONS = ['approve', 'return'] as const
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number]

/** The statuses the coordinator's review list shows (design choice 6): never a draft. */
export const REVIEW_LIST_STATUSES: readonly OutlineReviewStatus[] = ['submitted', 'approved', 'returned']

export const REVIEW_NOTE_MAX = 1000

/** A stored status read defensively: anything unknown reads `draft`. */
export function readReviewStatus(value: unknown): OutlineReviewStatus {
  return (OUTLINE_REVIEW_STATUSES as readonly unknown[]).includes(value) ? (value as OutlineReviewStatus) : 'draft'
}

export const outlineSubmitSchema = z.object({ id: z.uuid() }).strict()

/**
 * `POST /outlines/{id}/review`: the decision, the note (required to return and at most 1000 characters, checked by
 * `reviewMove` so it answers 422 `note_required` or `note_too_long`) and the `updatedAt` of the outline the reviewer read (409 `outline_changed` when it moved since).
 */
export const outlineReviewSchema = z
  .object({
    id: z.uuid(),
    decision: z.enum(REVIEW_DECISIONS),
    // The 1000-character rule answers 422 `note_too_long` from `reviewMove`; this bound only stops an absurd body.
    note: z
      .string()
      .max(REVIEW_NOTE_MAX * 4)
      .optional()
      .nullable(),
    updatedAt: z.iso.datetime({ offset: true }),
  })
  .strict()

export type OutlineReviewInput = z.infer<typeof outlineReviewSchema>

/** The trimmed note, or null for an absent or blank one. */
export function cleanNote(note: string | null | undefined): string | null {
  const trimmed = (note ?? '').trim()
  return trimmed.length > 0 ? trimmed : null
}

export type SubmitMove =
  { kind: 'move'; status: 'submitted' } | { kind: 'unchanged' } | { kind: 'refuse'; code: TrainingErrorCode }

/**
 * Submitting (design choice 3): only an outline attached to a session or a recurring activity (409
 * `outline_not_attached`); a draft or a returned outline becomes `submitted`; a submitted or approved one stays as it
 * is (a repeated tap changes nothing).
 */
export function submitMove(outline: {
  occurrenceId?: string | null
  activityId?: string | null
  reviewStatus: OutlineReviewStatus
}): SubmitMove {
  if (!outline.occurrenceId && !outline.activityId) return { kind: 'refuse', code: 'outline_not_attached' }
  if (outline.reviewStatus === 'draft' || outline.reviewStatus === 'returned')
    return { kind: 'move', status: 'submitted' }
  return { kind: 'unchanged' }
}

export type ReviewMove =
  { kind: 'move'; status: 'approved' | 'returned'; note: string | null } | { kind: 'refuse'; code: TrainingErrorCode }

/** Whether two instants are the same to the millisecond; an unreadable one never matches. */
export function sameInstant(read: string, stored: Date): boolean {
  const time = new Date(read).getTime()
  return Number.isFinite(time) && time === stored.getTime()
}

/**
 * Reviewing: 409 `outline_changed` when the outline moved since the reviewer read it (a content change has reset it to
 * `draft` then), 409 `outline_not_attached` for an outline attached to neither a session nor a recurring activity (one
 * detached from its removed session, #2042), 409 `outline_not_submitted` unless it waits for a review, 422 `note_too_long` for a note over 1000
 * characters, 422 `note_required` for a return without a note; else `approved` (with an optional note) or `returned`
 * with its note.
 */
export function reviewMove(
  outline: {
    occurrenceId?: string | null
    activityId?: string | null
    reviewStatus: OutlineReviewStatus
    updatedAt: Date
  },
  input: Pick<OutlineReviewInput, 'decision' | 'note' | 'updatedAt'>,
): ReviewMove {
  if (!sameInstant(input.updatedAt, outline.updatedAt)) return { kind: 'refuse', code: 'outline_changed' }
  if (!outline.occurrenceId && !outline.activityId) return { kind: 'refuse', code: 'outline_not_attached' }
  if (outline.reviewStatus !== 'submitted') return { kind: 'refuse', code: 'outline_not_submitted' }
  const note = cleanNote(input.note)
  if (note && note.length > REVIEW_NOTE_MAX) return { kind: 'refuse', code: 'note_too_long' }
  if (input.decision === 'return') {
    return note ? { kind: 'move', status: 'returned', note } : { kind: 'refuse', code: 'note_required' }
  }
  return { kind: 'move', status: 'approved', note }
}

/**
 * The statuses a list asks for: `reviewStatus` alone, or within the review list (`view=review`) the review statuses
 * only (a draft asked for there finds nothing); null when the list is not narrowed by status.
 */
export function listStatuses(
  view: string | undefined,
  reviewStatus: OutlineReviewStatus | undefined,
): readonly OutlineReviewStatus[] | null {
  if (view === 'review') {
    if (!reviewStatus) return REVIEW_LIST_STATUSES
    return REVIEW_LIST_STATUSES.includes(reviewStatus) ? [reviewStatus] : []
  }
  return reviewStatus ? [reviewStatus] : null
}
