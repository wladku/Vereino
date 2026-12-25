// Input schemas of the `duties` commands (volunteer duty spec *API, Command, and Error Contracts*; #1126). Strict: an
// unknown field answers 400. Names and notes are trimmed; the window rule is checked in the command against the session.
import { z } from 'zod'
import {
  AUDIENCES,
  CAPACITY_MAX,
  CAPACITY_MIN,
  CUTOFF_HOURS_MAX,
  CUTOFF_HOURS_MIN,
  NAME_MAX,
  NOTES_MAX,
  SLOT_AUDIENCES,
} from '../lib/rules'
import {
  DURATION_MAX,
  DURATION_MIN,
  START_OFFSET_MAX,
  START_OFFSET_MIN,
  TEMPLATE_ITEMS_MAX,
  TEMPLATE_ITEMS_MIN,
} from '../lib/templates'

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
    error: 'Name exactly one of occurrenceId and clubEventId',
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

/** Phase 4 (REQ-VD14, #1129): staff assign `personId` to the slot `id`. */
export const assignSchema = z.object({ id: z.uuid(), personId: z.uuid() }).strict()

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
    /** #1948: the session was settled as not held after its end, so its slots end without a notice. */
    quiet: z.boolean().optional(),
  })
  .loose()

export const activityEventSchema = z
  .object({ activityId: z.uuid(), version: z.string().optional(), now: z.string().optional() })
  .loose()

export const clubEventEventSchema = z
  .object({ clubEventId: z.uuid(), version: z.string().optional(), now: z.string().optional() })
  .loose()

// Templates (phase 2, #1127; *Data Models* → `duties_templates`).
export const templateItemSchema = z
  .object({
    name,
    capacity,
    startOffsetMinutes: z.number().int().min(START_OFFSET_MIN).max(START_OFFSET_MAX),
    durationMinutes: z.number().int().min(DURATION_MIN).max(DURATION_MAX),
    audience: z.enum(AUDIENCES),
    notes: notes.optional(),
  })
  .strict()

const templateItems = z.array(templateItemSchema).min(TEMPLATE_ITEMS_MIN).max(TEMPLATE_ITEMS_MAX)

export const createTemplateSchema = z.object({ sectionId: z.uuid(), name, items: templateItems }).strict()

export const updateTemplateSchema = z
  .object({ id: z.uuid(), name: name.optional(), items: templateItems.optional(), updatedAt: z.string() })
  .strict()

export const applyTemplateSchema = z.object({ id: z.uuid(), templateId: z.uuid() }).strict()
