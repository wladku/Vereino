// Input schemas of the `pilot_register` routes and commands (pilot register spec *API, Command, and Error
// Contracts*; #993). Scope never comes from input: the operator scope is the environment's, a club scope the event's.
import { z } from 'zod'
import { USAGE_METRIC_KEYS } from '@vereino/core'
import { calendarDateSchema } from '@/modules/foundation'
import { isEmptyPatch, patchOf } from '../lib/pilot-changes'
import { LAPSE_STAGES } from '../lib/lapse'
import { CORRECTABLE_STATUSES, PILOT_STATUSES } from '../lib/status'
import { TIER_LABEL_MAX, TIER_MIN_PLAYERS_MAX } from '../lib/tiers'
import { USAGE_SORTS } from '../lib/usage-list'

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

// Operator usage statistics (DD-US11, REQ-US06; #1400): mark (true) or unmark (false) a not counted row as a staging
// pilot, with a reason for the history.
export const stagingPilotSchema = z.object({
  id: z.uuid(),
  updatedAt: versionSchema,
  stagingPilot: z.boolean(),
  reason: reasonSchema,
})

// The usage step's rows (#1400): catalogue keys and integers ≥ 0 only (the step has already dropped anything else).
export const recordUsageSchema = z.object({
  rows: z
    .array(
      z.object({
        day: calendarDateSchema,
        metric: z.enum(USAGE_METRIC_KEYS),
        value: z.number().int().min(0).max(2_147_483_647),
      }),
    )
    .min(1)
    .max(USAGE_METRIC_KEYS.length * 7),
})

export const usageListQuerySchema = z.object({
  group: z.enum([...PILOT_STATUSES, 'staging_pilot']).optional(),
  counted: z.enum(['watched', 'not_counted']).default('watched'),
  q: z.string().trim().max(100).optional(),
  sort: z.enum(USAGE_SORTS).default('club'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
})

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
