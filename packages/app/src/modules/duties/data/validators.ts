// Input schemas of the `duties` commands (volunteer duty spec *API, Command, and Error Contracts*; #1126). Strict: an
// unknown field answers 400. Names and notes are trimmed; the window rule is checked in the command against the session.
import { z } from 'zod'
import {
  CAPACITY_MAX,
  CAPACITY_MIN,
  CUTOFF_HOURS_MAX,
  CUTOFF_HOURS_MIN,
  NAME_MAX,
  NOTES_MAX,
  SLOT_AUDIENCES,
} from '../lib/rules'

const name = z.string().trim().min(1).max(NAME_MAX)
const notes = z.string().trim().max(NOTES_MAX).nullable()
const instant = z.iso.datetime({ offset: true })
const capacity = z.number().int().min(CAPACITY_MIN).max(CAPACITY_MAX)

export const settingsUpdateSchema = z
  .object({
    enabled: z.boolean().optional(),
    withdrawCutoffHours: z.number().int().min(CUTOFF_HOURS_MIN).max(CUTOFF_HOURS_MAX).optional(),
    updatedAt: z.string().optional(),
  })
  .strict()

/**
 * A slot on a session (`occurrenceId`, audience `group` by default or `section`) or on a club event as a whole
 * (`clubEventId`, audience `event`; phase 5, REQ-VD16): exactly one of the two ids. The audience is checked against
 * the target in the command (400 `duties_audience_invalid`).
 */
export const createSlotSchema = z
  .object({
    occurrenceId: z.uuid().optional(),
    clubEventId: z.uuid().optional(),
    name,
    startsAt: instant.optional(),
    endsAt: instant.optional(),
    capacity,
    audience: z.enum(SLOT_AUDIENCES).optional(),
    notes: notes.optional(),
  })
  .strict()
  .refine((input) => (input.occurrenceId === undefined) !== (input.clubEventId === undefined), {
    message: 'Name exactly one of occurrenceId and clubEventId',
    path: ['occurrenceId'],
  })

export const updateSlotSchema = z
  .object({
    id: z.uuid(),
    name: name.optional(),
    startsAt: instant.optional(),
    endsAt: instant.optional(),
    capacity: capacity.optional(),
    audience: z.enum(SLOT_AUDIENCES).optional(),
    notes: notes.optional(),
    updatedAt: z.string(),
  })
  .strict()

export const versionedSchema = z.object({ id: z.uuid(), updatedAt: z.string() }).strict()

export const signUpSchema = z.object({ id: z.uuid() }).strict()

export const contactsRevealSchema = z
  .object({ slotId: z.uuid(), personIds: z.array(z.uuid()), actingRole: z.enum(['coordinator', 'club_admin']) })
  .strict()

export const jobSchema = z.object({ now: z.string().optional() }).loose()

export const sessionEventSchema = z
  .object({
    occurrenceId: z.uuid(),
    kinds: z.array(z.string()).optional(),
    version: z.string().optional(),
    now: z.string().optional(),
  })
  .loose()

export const activityEventSchema = z
  .object({ activityId: z.uuid(), version: z.string().optional(), now: z.string().optional() })
  .loose()

export const clubEventEventSchema = z
  .object({ clubEventId: z.uuid(), version: z.string().optional(), now: z.string().optional() })
  .loose()
