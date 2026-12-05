// Input schemas of `open_events` (open tournaments spec *API, Command, and Error Contracts*, M-OE2, REQ-OE01; #1111;
// the entries of phase 2, #1112). Client-safe: the public form validates with the same schemas the server applies.
// Structural bounds only; the rules that need the club event (public, start, cancelled) live in `lib/setup.ts`.
import { z } from 'zod'
import { ENTRY_LIMITS, normalizePhone } from '../lib/entries'
import { FEE_STATES, FEE_TIERS } from '../lib/fees'
import { CATEGORY_KINDS, SETUP_LIMITS } from '../lib/setup'
import { ENTRY_STATES, ENTRY_TABS } from '../lib/states'
import { MAX_PLACE } from '../lib/standings'

/** A blank text becomes null (the form sends empty inputs as ''). */
const optionalText = (max: number) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
    z.string().trim().max(max).nullable().optional(),
  )

const fee = z.number().int().min(0).max(SETUP_LIMITS.fee)
const birthYear = z.number().int().min(1900).max(2100)

export const categoryInputSchema = z.object({
  id: z.uuid().nullable().optional(),
  name: z.string().trim().min(1).max(SETUP_LIMITS.categoryName),
  kind: z.enum(CATEGORY_KINDS),
  birthYearFrom: birthYear,
  birthYearTo: birthYear,
  places: z.number().int().min(1).max(SETUP_LIMITS.places).nullable().optional(),
  feeStandard: fee,
  feeMember: fee.nullable().optional(),
  feePartner: fee.nullable().optional(),
})

export const partnerClubInputSchema = z.object({
  id: z.uuid().nullable().optional(),
  name: z.string().max(SETUP_LIMITS.partnerClubName),
  institutionId: z.uuid().nullable().optional(),
})

export const openEventSaveSchema = z.object({
  clubEventId: z.uuid(),
  signupEnabled: z.boolean(),
  signupClosesAt: z.iso.datetime({ offset: true }).nullable(),
  contactName: optionalText(SETUP_LIMITS.contactName),
  contactEmail: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
    z.email().max(254).nullable().optional(),
  ),
  contactPhone: optionalText(SETUP_LIMITS.contactPhone),
  rulesUrl: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
    z
      .url({ protocol: /^https?$/ })
      .max(500)
      .nullable()
      .optional(),
  ),
  informationText: optionalText(SETUP_LIMITS.informationText),
  /** Ignored unless the caller names organisers (DD-OE12). */
  organizerPersonIds: z.array(z.uuid()).max(SETUP_LIMITS.organisers).optional(),
  partnerClubs: z.array(partnerClubInputSchema).max(SETUP_LIMITS.partnerClubs).default([]),
  categories: z.array(categoryInputSchema).max(SETUP_LIMITS.categories),
  /** The open event's version; null or absent for the first save. */
  updatedAt: z.string().nullable().optional(),
})

export type OpenEventSaveInput = z.output<typeof openEventSaveSchema>

// --- Entries (open tournaments spec BR-OE1, BR-OE2, REQ-OE03…REQ-OE09; #1112) ---

const entryName = z.string().trim().min(1).max(ENTRY_LIMITS.name)
const entrantEmail = z.string().trim().max(ENTRY_LIMITS.email).pipe(z.email())
const entrantPhone = z
  .string()
  .max(40)
  .transform((value, ctx) => {
    const normalized = normalizePhone(value)
    if (normalized === null) {
      ctx.addIssue({ code: 'custom', message: 'Expected a phone number' })
      return z.NEVER
    }
    return normalized
  })
const entryNote = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
  z.string().trim().max(ENTRY_LIMITS.note).nullable().optional(),
)
const partnerClubId = z.uuid().nullable().optional()

/** The fields both kinds share: the category, the contact, the claim and the note. */
const entryBase = {
  categoryId: z.uuid(),
  contactFirstName: entryName,
  contactLastName: entryName,
  email: entrantEmail,
  phone: entrantPhone,
  feeTierClaim: z.enum(FEE_TIERS).default('standard'),
  partnerClubId,
  note: entryNote,
}

/** BR-OE1: a team. */
export const teamEntrySchema = z
  .object({
    kind: z.literal('team'),
    ...entryBase,
    teamName: z.string().trim().min(1).max(ENTRY_LIMITS.teamName),
    clubName: z.string().trim().min(1).max(ENTRY_LIMITS.clubName),
    playersCount: z.number().int().min(ENTRY_LIMITS.playersMin).max(ENTRY_LIMITS.playersMax),
  })
  .strict()

/** BR-OE2: a child signed up by a guardian (Q-OE12: no adult signs themself up). */
export const individualEntrySchema = z
  .object({
    kind: z.literal('individual'),
    ...entryBase,
    childFirstName: entryName,
    childLastName: entryName,
    birthYear: z.number().int().min(1900).max(2100),
    childClubName: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
      z.string().trim().max(ENTRY_LIMITS.clubName).nullable().optional(),
    ),
    guardianStatement: z.literal(true),
  })
  .strict()

const entryFieldsSchema = z.discriminatedUnion('kind', [teamEntrySchema, individualEntrySchema])

/** The acknowledgements, the honeypot and the language of the public form (P-OE2). */
const formExtras = {
  rulesAccepted: z.literal(true),
  privacyAcknowledged: z.literal(true),
  // The honeypot: the command refuses any filled value (`entry_refused`) before parsing, so no length limit here
  // turns a long bot value into field errors instead.
  website: z.string().optional(),
  locale: z.string().max(16).nullable().optional(),
}

/** The public form (P-OE2): the fields of BR-OE1 or BR-OE2 with the acknowledgements, the honeypot and the language. */
export const entrySubmitSchema = z.discriminatedUnion('kind', [
  teamEntrySchema.extend(formExtras),
  individualEntrySchema.extend(formExtras),
])

export type EntrySubmitInput = z.output<typeof entrySubmitSchema>
export type EntryFieldsInput = z.output<typeof entryFieldsSchema>

/** REQ-OE09: an entry the organiser adds by hand — the same fields, no acknowledgements, the phone agreement. */
export const entryAddSchema = z
  .object({
    clubEventId: z.uuid(),
    entry: entryFieldsSchema,
    agreedByPhone: z.literal(true),
    locale: z.string().max(16).nullable().optional(),
  })
  .strict()

/** A personal link's token in the body (P-OE3, P-OE4). */
export const entryTokenSchema = z.object({ token: z.string().min(1).max(128) }).strict()

/** "Send again" and "Send me a new link" (uniform 202). */
export const entryEmailSchema = z.object({ email: entrantEmail }).strict()

const version = z.string().optional()

/** `feeTier` is the tier the organiser confirms (DD-OE10, #1113); without it the entrant's claim stands. */
export const acceptEntrySchema = z
  .object({
    id: z.uuid(),
    feeTier: z.enum(FEE_TIERS).optional(),
    overLimit: z.boolean().optional(),
    updatedAt: version,
  })
  .strict()

/** "Paid in cash" / "Paid by transfer" (DD-OE09, #1113): the day the money arrived, in the club's calendar. */
export const recordFeeSchema = z
  .object({
    id: z.uuid(),
    method: z.enum(['cash', 'transfer']),
    paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    updatedAt: version,
  })
  .strict()

/** BR-OE8: the organiser cancels the fee of an entry withdrawn after the deadline. */
export const cancelFeeSchema = z.object({ id: z.uuid(), updatedAt: version }).strict()

export const waitEntrySchema = z.object({ id: z.uuid(), updatedAt: version }).strict()

export const rejectEntrySchema = z
  .object({ id: z.uuid(), reason: z.string().trim().min(1).max(ENTRY_LIMITS.reason), updatedAt: version })
  .strict()

export const withdrawForEntrantSchema = z.object({ id: z.uuid(), updatedAt: version }).strict()

/** M-OE4 (#1114): "Arrived" with the players a team brought; `arrived: false` clears the check-in. */
export const checkInSchema = z
  .object({
    id: z.uuid(),
    arrived: z.boolean(),
    players: z.number().int().min(ENTRY_LIMITS.playersMin).max(ENTRY_LIMITS.playersMax).nullable().optional(),
    updatedAt: version,
  })
  .strict()

/**
 * M-OE6 (#1114, BR-OE10): the places of a team category's accepted entries (ties allowed, unplaced teams left out) and
 * whether they are published. `updatedAt` is the version the standings were read at: null while the category has none.
 */
export const standingsSaveSchema = z
  .object({
    categoryId: z.uuid(),
    places: z
      .array(z.object({ entryId: z.uuid(), place: z.number().int().min(1).max(MAX_PLACE) }).strict())
      .max(MAX_PLACE),
    published: z.boolean(),
    updatedAt: z.string().nullable(),
  })
  .strict()

export type StandingsSaveInput = z.output<typeof standingsSaveSchema>

/** M-OE5 (#1114): the start list as JSON, or (`format=csv`) as a CSV download. */
export const startListQuerySchema = z.object({ format: z.enum(['json', 'csv']).default('json') }).loose()

export const entryListQuerySchema = z
  .object({
    clubEventId: z.uuid().optional(),
    categoryId: z.uuid().optional(),
    tab: z.enum(ENTRY_TABS).optional(),
    // An organiser never sees an entry before its e-mail is confirmed (REQ-OE05): `unconfirmed` is no filter value.
    state: z.enum(ENTRY_STATES).exclude(['unconfirmed']).optional(),
    feeTierClaim: z.enum(FEE_TIERS).optional(),
    feeState: z.enum(FEE_STATES).optional(),
    q: z.string().trim().max(100).optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(200).default(50),
  })
  .loose()

export type EntryListQuery = z.output<typeof entryListQuerySchema>
