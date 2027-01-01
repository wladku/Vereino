// Input schemas of the `communication` commands and routes (foundation III *API, Command, and Error Contracts*).
import { z } from 'zod'
import { AUDIENCE_KINDS } from '@vereino/core'
import { DIRECT_TARGETS } from '../lib/direct-rules'
import { BODY_MAX, SUBJECT_MAX, THREAD_SCOPE_TYPES } from '../lib/thread-rules'
import { THREAD_SCOPE_TYPE_PATTERN, isModuleThreadScopeType } from '../lib/thread-scopes'

export { BODY_MAX, SUBJECT_MAX }

const subject = z.string().trim().min(1).max(SUBJECT_MAX)
const body = z.string().trim().min(1).max(BODY_MAX)

export const audienceSchema = z
  .object({
    kind: z.enum(AUDIENCE_KINDS),
    ids: z.array(z.uuid()).max(200).optional(),
  })
  .strict()
  .refine((value) => value.kind === 'club' || (value.ids?.length ?? 0) > 0, {
    error: 'Choose who receives the message',
    path: ['ids'],
  })
  .refine((value) => value.kind === 'persons' || (value.ids?.length ?? 0) <= 1, {
    error: 'An announcement addresses one target',
    path: ['ids'],
  })

export type AudienceInput = z.output<typeof audienceSchema>

export const threadCreateSchema = z.object({ audience: audienceSchema, subject, body }).strict()

/** A module scope type (#1860, D-067 PC-8): the pattern, never a built-in type. */
const moduleScopeType = z
  .string()
  .regex(THREAD_SCOPE_TYPE_PATTERN)
  .refine(isModuleThreadScopeType, { error: 'A built-in scope type is addressed through `audience`' })

/**
 * `communication.threads.create_in_scope` (#1860, D-067 PC-8): a thread in a scope a module registered; the scope's
 * provider decides who may post and whom it reaches.
 */
export const scopedThreadCreateSchema = z
  .object({ scope: z.object({ type: moduleScopeType, id: z.uuid() }).strict(), subject, body })
  .strict()

/**
 * `communication.threads.start_direct` (DD-M18): a member writes about a household member (`personId`: themself or a
 * ward) to the coaches of a group that member takes part in today, or to the coordinators of its section.
 */
export const directThreadSchema = z
  .object({ personId: z.uuid(), groupId: z.uuid(), to: z.enum(DIRECT_TARGETS), subject, body })
  .strict()

export const audiencePreviewSchema = z.object({ audience: audienceSchema }).strict()

export const threadReplySchema = z.object({ threadId: z.uuid(), body }).strict()

export const messageReviseSchema = z.object({ threadId: z.uuid(), messageId: z.uuid(), body }).strict()

export const messageDeleteSchema = z.object({ threadId: z.uuid(), messageId: z.uuid() }).strict()

export const threadReadSchema = z.object({ threadId: z.uuid() }).strict()

/** `communication.threads.mark_case`: the thread; its version travels in the optimistic-lock header (S5.2). */
export const threadMarkCaseSchema = z.object({ threadId: z.uuid() }).strict()

/** The cancellation subscriber's command input: the session and the cancellation's event key (S4.6). */
export const cancellationSchema = z
  .object({
    occurrenceId: z.uuid(),
    eventKey: z.string().min(1).max(200),
    actorUserId: z.uuid().nullable().optional(),
    /** Who cancelled and in which role (R01, #139); absent for an event older than #139. */
    actorPersonId: z.uuid().nullable().optional(),
    actingRole: z.string().min(1).max(40).nullable().optional(),
  })
  .strict()

const reschedulePointSchema = z
  .object({
    startAt: z.iso.datetime(),
    endAt: z.iso.datetime(),
    placeId: z.uuid().nullable(),
    venueName: z.string().max(200).nullable(),
    gatheringMinutesBefore: z.number().int().nullable(),
  })
  .strict()

const rescheduleRuleSchema = z
  .object({
    startTime: z.string().min(1).max(8),
    endTime: z.string().min(1).max(8),
    placeId: z.uuid().nullable(),
    venueName: z.string().max(200).nullable(),
    gatheringMinutesBefore: z.number().int().nullable(),
  })
  .strict()

/**
 * The moved-session subscribers' command input (REQ-A09, #271): a session with the `change` of
 * `activities.occurrence.updated`, or an activity with the `scheduleChange` of `activities.activity.updated`; the
 * event key (the record id and the version the change wrote) and who made it.
 */
export const rescheduleSchema = z
  .object({
    occurrenceId: z.uuid().optional(),
    activityId: z.uuid().optional(),
    eventKey: z.string().min(1).max(200),
    change: z
      .object({
        kinds: z.array(z.enum(['time', 'place', 'gathering', 'restored'])).min(1),
        before: reschedulePointSchema,
      })
      .strict()
      .optional(),
    scheduleChange: z
      .object({
        from: z.iso.date(),
        movedCount: z.number().int().min(1),
        before: rescheduleRuleSchema,
        after: rescheduleRuleSchema,
      })
      .strict()
      .optional(),
    actorUserId: z.uuid().nullable().optional(),
    actorPersonId: z.uuid().nullable().optional(),
    actingRole: z.string().min(1).max(40).nullable().optional(),
  })
  .strict()
  .refine(
    (input) =>
      (input.occurrenceId !== undefined && input.change !== undefined && input.activityId === undefined) ||
      (input.activityId !== undefined && input.scheduleChange !== undefined && input.occurrenceId === undefined),
    { error: 'a session with its change, or an activity with its schedule change' },
  )

export const threadListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).optional(),
    pageSize: z.coerce.number().int().min(1).max(100).optional(),
    scopeType: z
      .union([z.enum(THREAD_SCOPE_TYPES), moduleScopeType])
      .optional()
      .describe(
        'A built-in scope type, or the type of a scope a module registered (#1860): then `scopeId` is required and the scope’s provider decides who reads it',
      ),
    scopeId: z.uuid().optional(),
    sectionId: z
      .uuid()
      .optional()
      .describe(
        'The threads of a section, its groups, activities and sessions; a section outside the caller’s grants lists nothing',
      ),
    wardId: z
      .uuid()
      .optional()
      .describe(
        'The threads about one of the caller’s wards (E06-S20): its groups’ and their sections’ threads and the direct threads it takes part in; another person lists nothing',
      ),
    unread: z.enum(['0', '1']).optional(),
    isCase: z.enum(['0', '1']).optional(),
    as: z.enum(['member', 'staff']).optional(),
  })
  .refine((value) => !isModuleThreadScopeType(value.scopeType) || value.scopeId !== undefined, {
    error: 'A module scope lists the threads of one scope: name it',
    path: ['scopeId'],
  })

export const deliveriesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  problems: z.enum(['0', '1']).optional(),
  messageId: z.uuid().optional(),
})

/** `GET /api/communication/threads/{id}/read-status` (#2188): one page of the people who have not opened the thread. */
export const readStatusQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
})

export const targetsQuerySchema = z.object({
  kind: z.enum(['section', 'group', 'activity', 'occurrence']).optional(),
  q: z.string().trim().max(100).optional(),
})

export const shareTextQuerySchema = z
  .object({ occurrenceId: z.uuid().optional(), threadId: z.uuid().optional() })
  .refine((value) => Boolean(value.occurrenceId) !== Boolean(value.threadId), {
    error: 'Name either a session or a thread',
  })
