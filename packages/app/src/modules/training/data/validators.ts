// Input schemas of the `training` routes and commands (training outlines spec *API, Command, and Error Contracts*,
// *Data Models* → `training_outlines`; #683). The parts' shape and limits live in `lib/outline.ts`.
import { z } from 'zod'
import { OUTLINE_LANGUAGES, OUTLINE_LIMITS, OUTLINE_PARTS, outlinePartsSchema } from '../lib/outline'
import { PUBLISH_VISIBILITIES, REPORT_NOTE_MAX, REPORT_REASONS, STARS } from '../lib/library'
import { OUTLINE_REVIEW_STATUSES } from '../lib/review'

const text = (max: number) => z.string().trim().max(max)

const contentShape = {
  language: z.enum(OUTLINE_LANGUAGES),
  topic: text(OUTLINE_LIMITS.topic.max).min(OUTLINE_LIMITS.topic.min),
  goal: text(OUTLINE_LIMITS.goal).default(''),
  specificGoals: text(OUTLINE_LIMITS.specificGoals).default(''),
  ageCategory: text(OUTLINE_LIMITS.ageCategory).min(1),
  durationMinutes: z.number().int().min(OUTLINE_LIMITS.duration.min).max(OUTLINE_LIMITS.duration.max),
  playersCount: z
    .number()
    .int()
    .min(OUTLINE_LIMITS.players.min)
    .max(OUTLINE_LIMITS.players.max)
    .nullable()
    .default(null),
  equipment: text(OUTLINE_LIMITS.equipment).default(''),
  parts: outlinePartsSchema,
}

const createShape = {
  ...contentShape,
  occurrenceId: z.uuid().optional(),
  activityId: z.uuid().optional(),
  groupId: z.uuid().optional(),
}

const oneTarget = {
  check: (value: { occurrenceId?: string; activityId?: string }) =>
    [value.occurrenceId, value.activityId].filter(Boolean).length <= 1,
  error: { message: 'Give a session or an activity, not both', path: ['activityId'] },
}

/**
 * A new outline: an own outline, or written straight for one session (`occurrenceId`) or as the series outline of a
 * recurring activity (`activityId`); `groupId` files an own outline under a group the caller coaches.
 */
export const outlineCreateSchema = z.object(createShape).strict().refine(oneTarget.check, oneTarget.error)

/**
 * The outline `training.outlines.create_from_file` writes (training outline attachments spec DD-OA05; #1733): today's
 * create input with the defaults the `from-file` route filled in, where the age category may be empty.
 */
export const fileOutlineCreateSchema = z
  .object({ ...createShape, ageCategory: text(OUTLINE_LIMITS.ageCategory) })
  .strict()
  .refine(oneTarget.check, oneTarget.error)

/**
 * The fields of `POST /api/training/outlines/from-file` next to `file` (DD-OA08): the target (a session, a recurring
 * activity or none), and an optional topic, age category, length and language; the route fills the defaults.
 */
export const outlineFromFileSchema = z
  .object({
    occurrenceId: z.uuid().optional(),
    activityId: z.uuid().optional(),
    topic: text(OUTLINE_LIMITS.topic.max).optional(),
    ageCategory: text(OUTLINE_LIMITS.ageCategory).optional(),
    durationMinutes: z.coerce
      .number()
      .int()
      .min(OUTLINE_LIMITS.duration.min)
      .max(OUTLINE_LIMITS.duration.max)
      .optional(),
    language: z.enum(OUTLINE_LANGUAGES).optional(),
  })
  .strict()
  .refine(oneTarget.check, oneTarget.error)

/** A change of the content; the lock token travels in the platform header. */
export const outlineUpdateSchema = z
  .object({
    id: z.uuid(),
    language: contentShape.language.optional(),
    topic: contentShape.topic.optional(),
    goal: text(OUTLINE_LIMITS.goal).optional(),
    specificGoals: text(OUTLINE_LIMITS.specificGoals).optional(),
    // May be empty: a file-only outline has no category to invent (DD-OA05; #1733); the typed editor still asks.
    ageCategory: text(OUTLINE_LIMITS.ageCategory).optional(),
    durationMinutes: contentShape.durationMinutes.optional(),
    playersCount: z
      .number()
      .int()
      .min(OUTLINE_LIMITS.players.min)
      .max(OUTLINE_LIMITS.players.max)
      .nullable()
      .optional(),
    equipment: text(OUTLINE_LIMITS.equipment).optional(),
    parts: outlinePartsSchema.optional(),
  })
  .strict()

export const outlineDeleteSchema = z.object({ id: z.uuid() }).strict()

/** Copies an outline into a session, or makes it the series outline of a recurring activity (DD-O07). */
export const outlineAttachSchema = z
  .object({ id: z.uuid(), occurrenceId: z.uuid().optional(), activityId: z.uuid().optional() })
  .strict()
  .refine((value) => [value.occurrenceId, value.activityId].filter(Boolean).length === 1, {
    error: 'Give exactly one of occurrenceId and activityId',
    path: ['occurrenceId'],
  })

/** The session's own copy of its activity's series outline, made on first need (DD-O07); idempotent. */
export const ensureCopySchema = z.object({ occurrenceId: z.uuid() }).strict()

/** An image on one exercise (`multipart/form-data` fields next to `file`). */
export const imageTargetSchema = z
  .object({
    id: z.uuid(),
    part: z.enum(OUTLINE_PARTS),
    index: z.coerce
      .number()
      .int()
      .min(0)
      .max(OUTLINE_LIMITS.exercisesPerPart - 1),
  })
  .strict()

export const imageRemoveSchema = z.object({ id: z.uuid(), attachmentId: z.uuid() }).strict()

/** A file on the whole outline (training outline attachments spec; #1732): the bytes travel beside the input. */
export const fileAddSchema = z.object({ id: z.uuid() }).strict()

export const fileRemoveSchema = z.object({ id: z.uuid(), attachmentId: z.uuid() }).strict()

/** The copies a session life-cycle change asks for (the `activities.occurrence.generated` subscriber). */
export const sessionChangesSchema = z
  .object({
    createdIds: z.array(z.uuid()).max(5000).default([]),
    removedIds: z.array(z.uuid()).max(5000).default([]),
  })
  .strict()

/**
 * `GET /api/training/outlines`: `view` `mine` (the caller's own outlines not attached anywhere — the ones to pick
 * from), `sessions` or the default `all` the caller's grants admit; filters by age category, topic text, session and
 * activity.
 */
export const outlineListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  sortField: z
    .enum(['topic', 'createdAt', 'updatedAt', 'sessionDate'])
    .optional()
    .describe(
      '`sessionDate`: the session outlines from today (club calendar) on, the next first, then the past ones, the most recent first, then the others by last change; `sortDir` does not apply (#1270)',
    ),
  sortDir: z.enum(['asc', 'desc']).optional(),
  ids: z.string().optional(),
  view: z
    .enum(['all', 'mine', 'sessions', 'series', 'review'])
    .optional()
    .describe(
      '`review`: the coordinator’s review list — the submitted, approved and returned outlines of the sections the caller coordinates (every section for the club administrator; #2028)',
    ),
  reviewStatus: z
    .enum(OUTLINE_REVIEW_STATUSES)
    .optional()
    .describe('Only outlines with this review status (#2028); the order is unchanged'),
  search: z.string().trim().max(200).optional(),
  ageCategory: z.string().trim().max(OUTLINE_LIMITS.ageCategory).optional(),
  part: z.enum(OUTLINE_PARTS).optional().describe('Only outlines with at least one exercise in this part (#847)'),
  occurrenceId: z.uuid().optional(),
  activityId: z.uuid().optional(),
})

// ---------------------------------------------------------------------------------------------------------------------
// The shared library (training outlines spec phase 4, *API*; E24-S05, #685)

/** Publishes an outline at `visibility`; `acceptTerms` accepts the library terms at the first publication. */
export const publishSchema = z
  .object({ id: z.uuid(), visibility: z.enum(PUBLISH_VISIBILITIES), acceptTerms: z.boolean().optional() })
  .strict()

export const withdrawSchema = z.object({ id: z.uuid() }).strict()

/** Copies a library entry into the club as the caller's own outline (REQ-O12). */
export const copySchema = z.object({ entryId: z.uuid() }).strict()

export const rateSchema = z
  .object({ entryId: z.uuid(), stars: z.number().int().min(STARS.min).max(STARS.max) })
  .strict()

export const reportSchema = z
  .object({
    entryId: z.uuid(),
    reason: z.enum(REPORT_REASONS),
    note: z.string().trim().max(REPORT_NOTE_MAX).nullable().default(null),
  })
  .strict()

/** The job of `activities.occurrence.completed`: the uses of the closed session's library outline. */
export const recordUsesSchema = z.object({ occurrenceId: z.uuid() }).strict()

/** The job of `people.person.updated` and the anonymisation: the author's name leaves the library. */
export const stripAuthorSchema = z.object({ personId: z.uuid() }).strict()

/** The job of `club_core.settings.updated`: entries above the club's level are withdrawn (BR-O5). */
export const applyLevelSchema = z.object({}).strict()
