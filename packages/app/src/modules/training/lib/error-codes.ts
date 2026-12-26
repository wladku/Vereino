// Error codes owned by `training` (engineering standards S6.7; training outlines spec *API, Command, and Error
// Contracts*, BR-O2, BR-O3; #683). Thrown through `api/errors.ts`. A stale lock token answers the platform's
// `optimistic_lock_conflict`, a target outside the caller's grants the foundation's `scope_denied`.
import type { ErrorCodeTable } from '@vereino/core'

export const errorCodes = [
  // BR-O2: a session has at most one outline, a recurring activity one series outline.
  { code: 'outline_exists', status: 409, messageKey: 'training.errors.outline_exists' },
  // BR-O3: read-only 72 hours after the session's end.
  { code: 'outline_locked', status: 409, messageKey: 'training.errors.outline_locked' },
  // An unknown session or activity (or one of another club), or a session outline moved to another session.
  { code: 'outline_reference_invalid', status: 422, messageKey: 'training.errors.outline_reference_invalid' },
  // A series outline needs a recurring activity.
  { code: 'outline_activity_not_recurring', status: 422, messageKey: 'training.errors.outline_activity_not_recurring' },
  // Images (JPEG, PNG or WebP up to 5 MB, at most 12 per outline, one per exercise).
  { code: 'outline_image_missing', status: 422, messageKey: 'training.errors.outline_image_missing' },
  {
    code: 'outline_image_format_unsupported',
    status: 422,
    messageKey: 'training.errors.outline_image_format_unsupported',
  },
  { code: 'outline_image_too_large', status: 422, messageKey: 'training.errors.outline_image_too_large' },
  { code: 'outline_images_limit_reached', status: 422, messageKey: 'training.errors.outline_images_limit_reached' },
  { code: 'outline_exercise_not_found', status: 422, messageKey: 'training.errors.outline_exercise_not_found' },
  // Files of a whole outline (training outline attachments spec BR-OA1, DD-OA03; #1732): a PDF up to 10 MB or a photo
  // (JPEG, PNG or WebP) up to 5 MB, at most 5 per outline.
  { code: 'outline_file_missing', status: 422, messageKey: 'training.errors.outline_file_missing' },
  {
    code: 'outline_file_format_unsupported',
    status: 422,
    messageKey: 'training.errors.outline_file_format_unsupported',
  },
  { code: 'outline_file_too_large', status: 422, messageKey: 'training.errors.outline_file_too_large' },
  { code: 'outline_files_limit_reached', status: 422, messageKey: 'training.errors.outline_files_limit_reached' },
  // BR-OA3 (#1733): a file-only outline (no exercise, at least one file) never enters the shared library.
  { code: 'outline_needs_typed_parts', status: 409, messageKey: 'training.errors.outline_needs_typed_parts' },
  // The exercise library (exercise library spec *API, Command, and Error Contracts*; #1690): an exercise the caller
  // may not read (or of another club) answers 404; one they may read but not change 403; a tag outside the
  // discipline's lists 422; a load into a part holding 12 exercises 409.
  { code: 'exercise_not_found', status: 404, messageKey: 'training.errors.exercise_not_found' },
  { code: 'exercise_not_editable', status: 403, messageKey: 'training.errors.exercise_not_editable' },
  { code: 'exercise_tag_unknown', status: 422, messageKey: 'training.errors.exercise_tag_unknown' },
  { code: 'part_full', status: 409, messageKey: 'training.errors.part_full' },
  // An exercise of a listed outline (phase 2, #1723) whose outline was re-published with that exercise changed or moved.
  { code: 'exercise_changed', status: 409, messageKey: 'training.errors.exercise_changed' },
  // Sharing an exercise (phase 3, #1690): an exercise with an image needs the author's confirmation of the rights to it
  // (⚠ L-EX4); a withdrawal of an exercise that is not shared.
  {
    code: 'exercise_image_rights_required',
    status: 422,
    messageKey: 'training.errors.exercise_image_rights_required',
  },
  { code: 'exercise_not_published', status: 404, messageKey: 'training.errors.exercise_not_published' },
  // The shared library (phase 4, E24-S05, #685). Without its configuration the library is off (DD-O10).
  { code: 'library_not_configured', status: 404, messageKey: 'training.errors.library_not_configured' },
  // BR-O4: a publication above the club's widest level.
  { code: 'visibility_above_club_level', status: 403, messageKey: 'training.errors.visibility_above_club_level' },
  // The author accepts the library terms before the first publication (*Security* → *Public content*).
  { code: 'library_terms_required', status: 409, messageKey: 'training.errors.library_terms_required' },
  // An unknown, hidden or removed entry, or one the viewer may not see; an outline that is not published.
  { code: 'library_entry_not_found', status: 404, messageKey: 'training.errors.library_entry_not_found' },
  { code: 'outline_not_published', status: 404, messageKey: 'training.errors.outline_not_published' },
  // BR-O6: a rating needs a use of the entry by the same coach.
  { code: 'rating_requires_use', status: 409, messageKey: 'training.errors.rating_requires_use' },
  // REQ-O15: one report per coach (or client address) and entry.
  { code: 'library_report_exists', status: 409, messageKey: 'training.errors.library_report_exists' },
  // The inspection pack (season plan and inspection pack spec, phase 1; #2026): a group the caller does not coach or
  // coordinate (or of another club) answers like an unknown one.
  { code: 'group_not_in_scope', status: 404, messageKey: 'training.errors.group_not_in_scope' },
  // The season plan (phase 2; #2027): one row per group and week; a writer the club setting `trainingPlanAuthor` does
  // not name (a coordinator under `coach`, a coach under `coordinator`); a linked outline of another group.
  { code: 'plan_week_exists', status: 409, messageKey: 'training.errors.plan_week_exists' },
  { code: 'plan_forbidden_by_setting', status: 403, messageKey: 'training.errors.plan_forbidden_by_setting' },
  { code: 'outline_not_in_group', status: 422, messageKey: 'training.errors.outline_not_in_group' },
  // The coordinator's review (phase 3; #2028): only an outline of a session or a recurring activity is submitted; a
  // review needs a submitted outline unchanged since the reviewer read it; a return needs a note.
  { code: 'outline_not_attached', status: 409, messageKey: 'training.errors.outline_not_attached' },
  { code: 'outline_not_submitted', status: 409, messageKey: 'training.errors.outline_not_submitted' },
  { code: 'outline_changed', status: 409, messageKey: 'training.errors.outline_changed' },
  { code: 'note_required', status: 422, messageKey: 'training.errors.note_required' },
  { code: 'note_too_long', status: 422, messageKey: 'training.errors.note_too_long' },
  // An outline the reviewer does not coordinate (or of another club) answers like an unknown one.
  { code: 'outline_not_in_scope', status: 404, messageKey: 'training.errors.outline_not_in_scope' },
] as const satisfies ErrorCodeTable

export type TrainingErrorCode = (typeof errorCodes)[number]['code']

/**
 * The library codes an exercise shares with an outline, with their exercise wording (#1743): the code and status stay
 * the API contract of `errorCodes`; only the message names the exercise. Thrown through `api/errors.ts` by the
 * exercise publish, rating and report paths.
 */
export const exerciseErrorCodes = [
  { code: 'library_terms_required', status: 409, messageKey: 'training.errors.exercise_library_terms_required' },
  { code: 'rating_requires_use', status: 409, messageKey: 'training.errors.exercise_rating_requires_use' },
  { code: 'library_report_exists', status: 409, messageKey: 'training.errors.exercise_library_report_exists' },
] as const satisfies ErrorCodeTable
