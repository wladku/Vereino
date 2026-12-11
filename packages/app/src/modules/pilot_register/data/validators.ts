// Input schemas of the `pilot_register` routes and commands (pilot register spec *API, Command, and Error
// Contracts*; #993). Scope never comes from input: the operator scope is the environment's, a club scope the event's.
import { z } from 'zod'
import { calendarDateSchema } from '@/modules/foundation'
import { isEmptyPatch, patchOf } from '../lib/pilot-changes'
import { LAPSE_STAGES } from '../lib/lapse'
import { STAGING_PILOT_GROUP } from '../lib/staging-pilot'
import { CORRECTABLE_STATUSES, PILOT_STATUSES } from '../lib/status'
import { USAGE_GRANULARITIES } from '../lib/usage-detail'
import { USAGE_LIST_SETS, USAGE_LIST_SORTS } from '../lib/usage-list'
import { SUMMARY_PERIODS } from '../lib/usage-summary'
import { TIER_LABEL_MAX, TIER_MIN_PLAYERS_MAX } from '../lib/tiers'

const reasonSchema = z.string().trim().min(1).max(500)
const versionSchema = z.string().min(1).describe("The row's `updatedAt` as read (optimistic lock)")
const tierLabelSchema = z.string().trim().min(1).max(40)

export const pilotListQuerySchema = z.object({
  status: z.enum(PILOT_STATUSES).optional(),
  lapseStage: z.enum(LAPSE_STAGES).optional().describe('`due_for_deletion` lists the clubs "Do usunięcia" (phase 4)'),
  endingWithinDays: z.coerce.number().int().min(0).max(366).optional(),
  counted: z.enum(['true', 'false', 'all']).default('true'),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
})

/** `GET /api/pilot_register/usage/clubs` (operator usage statistics, #1396, REQ-US03). */
export const usageListQuerySchema = z.object({
  counted: z
    .enum(USAGE_LIST_SETS)
    .default('watched')
    .describe('`watched` (default): counted rows and staging pilots; `not_counted`: the other rows'),
  group: z
    .enum([...PILOT_STATUSES, STAGING_PILOT_GROUP])
    .optional()
    .describe('A register status (counted rows) or `staging_pilot`'),
  quiet: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional()
    .describe('`true`: only clubs in a quiet spell; `false`: only the others (#1397)'),
  q: z.string().trim().max(100).optional().describe('Club name or slug'),
  sort: z.enum(USAGE_LIST_SORTS).default('quiet').describe('`quiet` (default): quiet clubs first, then by club name'),
  dir: z.enum(['asc', 'desc']).default('asc'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
})

/** `GET /api/pilot_register/usage/summary` (#1397, REQ-US04). */
export const usageSummaryQuerySchema = z.object({
  period: z.enum(SUMMARY_PERIODS).default('7d').describe('The last 7 or 30 club days, or a calendar month'),
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional()
    .describe('`YYYY-MM` with `period=month`; default the current month'),
})

/** `GET /api/pilot_register/usage/clubs/{id}` (#1397, REQ-US05). */
export const usageDetailQuerySchema = z.object({
  from: calendarDateSchema.optional().describe('First club day; default 90 days before `to`'),
  to: calendarDateSchema.optional().describe('Last club day; default yesterday'),
  granularity: z.enum(USAGE_GRANULARITIES).default('day'),
})

export const pilotHistoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
})

export const pilotUpdateSchema = z
  .object({
    id: z.uuid(),
    updatedAt: versionSchema,
    reason: reasonSchema,
    startDate: calendarDateSchema.optional(),
    // Above 36 answers `length_too_long` (the command checks it).
    lengthMonths: z.number().int().min(1).max(120).optional(),
    firstPaidMonth: calendarDateSchema.nullable().optional(),
    agreedTierLabel: tierLabelSchema.nullable().optional(),
    counted: z.boolean().optional(),
    status: z.enum(CORRECTABLE_STATUSES).optional(),
    note: z.string().trim().max(2000).nullable().optional(),
  })
  .refine((input) => !isEmptyPatch(patchOf(input)), {
    message: 'Nothing to change',
  })

export const pilotMarkPaidSchema = z.object({
  id: z.uuid(),
  updatedAt: versionSchema,
  firstPaidMonth: calendarDateSchema,
  agreedTierLabel: tierLabelSchema,
  reason: z.string().trim().max(500).optional(),
})

export const pilotExtendSchema = z.object({
  id: z.uuid(),
  updatedAt: versionSchema,
  months: z.number().int().min(1).max(12),
  reason: reasonSchema,
})

export const pilotEndSchema = z.object({ id: z.uuid(), updatedAt: versionSchema, reason: reasonSchema })

/** `POST …/pilots/{id}/staging-pilot` (operator usage statistics, #1396): mark or unmark, always with a reason. */
export const pilotStagingPilotSchema = z.object({
  id: z.uuid(),
  updatedAt: versionSchema,
  stagingPilot: z.boolean(),
  reason: reasonSchema,
})

/** The usage step of the daily job (#1396): no input, the club comes from the job context. */
export const recordUsageSchema = z.object({})

// The system commands take the club from their job context only; the input carries no scope.
export const createForClubSchema = z.object({})

export const captureStartSchema = z.object({ userId: z.uuid() })

export const clubDeletedSchema = z.object({})

// The daily job's steps (status move, reminder; #995): the club and the day come from the job context and the clock.
export const dailyStepSchema = z.object({})

export const recordSnapshotSchema = z.object({})

// Size tiers (phase 2, REQ-PR07; #994). A label of 1–40 characters and a threshold of 0 or more active players.
const tierFieldsSchema = {
  label: z.string().trim().min(1).max(TIER_LABEL_MAX),
  minActivePlayers: z.number().int().min(0).max(TIER_MIN_PLAYERS_MAX),
}

export const tierListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(100),
})

export const tierCreateSchema = z.object(tierFieldsSchema)

export const tierUpdateSchema = z
  .object({
    id: z.uuid(),
    updatedAt: versionSchema,
    label: tierFieldsSchema.label.optional(),
    minActivePlayers: tierFieldsSchema.minActivePlayers.optional(),
  })
  .refine((input) => input.label !== undefined || input.minActivePlayers !== undefined, {
    message: 'Nothing to change',
  })

export const tierDeleteSchema = z.object({ id: z.uuid(), updatedAt: versionSchema })

export type PilotUpdateInput = z.infer<typeof pilotUpdateSchema>
