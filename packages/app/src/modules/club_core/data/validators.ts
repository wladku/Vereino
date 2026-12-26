// Request schemas of `club_core`, shared by routes (OpenAPI) and commands. Public schemas never accept tenant or
// organization ids (`.strict()` rejects them); `null` clears a nullable field.
import { z } from 'zod'
import { isCalendarDate, isInvertedPeriod } from '@vereino/core'
import {
  CONTRACT_KINDS,
  CONTRACT_PARTY_TYPES,
  MAX_RATE_GROSZ,
  type CoachTermField,
  type FacilityTermField,
} from '../lib/contracts'
import { ACCESS_STATUSES, RESTRICTION_CAUSES, RESTRICTION_STAGES } from '../lib/access-state'
import { CONSENT_TEXT_KEYS } from '../lib/consent-texts'
import {
  EXTERNAL_PLACE_ADDRESS_MAX,
  EXTERNAL_PLACE_ADDRESS_MIN,
  EXTERNAL_PLACE_DEFAULT_KIND,
  EXTERNAL_PLACE_NAME_MAX,
  EXTERNAL_PLACE_NAME_MIN,
  PLACE_KINDS,
  placeContactsSchema,
} from '../lib/places'
import { PLACE_FILE_KINDS } from '../lib/files'
import { publicLinkUrlSchema, publicSlugSchema, publicationPatchSchema } from '../lib/publication'
import { clubSettingsPatchSchema } from '../lib/settings'

/** Institution types (club spec *Data Models* → `club_core_institutions.type`). */
export const INSTITUTION_TYPES = ['municipality', 'school', 'club', 'company', 'sponsor', 'other'] as const
export type InstitutionType = (typeof INSTITUTION_TYPES)[number]

const nameSchema = z.string().trim().min(1).max(200)

/**
 * A section's name (UX parity spec DD-U07): section-only, so the shared `nameSchema` of places, institutions and
 * materials keeps its 1–200 range. It accepts the stored range (1–200) because the edit form resends the name on every
 * save; the commands apply the 2–80 rule on create and rename (`lib/section-usage.ts` `sectionNameProblem`).
 */
const sectionNameSchema = z.string().trim().min(1).max(200)

/** Optional text: blank or null clears the field. */
const nullableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => (value ? value : null))

/** An optional e-mail address: blank or null clears it. */
const nullableEmail = z
  .union([z.email().max(320), z.literal(''), z.null()])
  .transform((value) => (value ? value : null))

/** A public slug (`lib/publication.ts`); blank or null clears it. */
const nullableSlug = z.union([z.literal('').transform(() => null), z.null(), publicSlugSchema])

/** A footer link (`lib/publication.ts`, #195): an http(s) URL; blank or null clears it. */
const nullableLink = z.union([z.literal('').transform(() => null), z.null(), publicLinkUrlSchema])

/**
 * Body of `PUT /api/club_core/settings`: any subset of the settings, the club's public slug, description, phone,
 * rules and privacy-policy URLs (#195),
 * and a partial `publication` (#29; the route also requires `club_core.publication.manage` for it); unknown keys (e.g.
 * scope ids or the logo, which has its own route) are rejected.
 */
export const clubSettingsUpdateSchema = clubSettingsPatchSchema
  .extend({
    // Well-formed only here; an unknown zone or a threshold outside 13–18 is a 422 business error of the command
    // (`clubSettingsRuleProblem`, #87).
    timezone: z.string().trim().min(1).max(100).optional(),
    ownAccountMinAge: z.number().int().optional(),
    // Outside 1–120 is a 422 business error of the command too (#471).
    formerParticipantRetentionMonths: z.number().int().optional(),
    publicSlug: nullableSlug.optional(),
    publicDescription: nullableText(4000).optional(),
    contactPhone: nullableText(50).optional(),
    bankAccount: nullableText(64).optional(),
    rulesUrl: nullableLink.optional(),
    privacyPolicyUrl: nullableLink.optional(),
    // The club's colour (#486): blank or null clears it; a value that is not a hex colour is a 422
    // `accent_color_invalid` of the command, so the cap here only bounds the request.
    accentColor: nullableText(20).optional(),
    publication: publicationPatchSchema.optional(),
    // The club's consent texts (#309): an empty string restores the built-in text; the 1000-character limit is a
    // 422 business error of the command, so the cap here only bounds the request.
    consentTexts: z.partialRecord(z.enum(CONSENT_TEXT_KEYS), z.string().max(20_000)).optional(),
    // The PZPN certification (SZSP copy view spec REQ-SZ01; #1020): an unknown level is the command's 400
    // `pzpn_level_invalid`, a section of another club its 404 `section_not_found`.
    pzpnCertificationLevel: z.string().max(20).nullable().optional(),
    pzpnSchoolSectionIds: z.array(z.uuid()).max(200).optional(),
    // The club-wide words for people (section vocabulary spec REQ-SV11; #1740): null = the derived rule; an id
    // outside `VOCABULARY_IDS` is the command's 422 `club_vocabulary_unknown` at the field.
    clubVocabulary: z.string().trim().min(1).max(40).nullable().optional(),
  })
  .strict()

const listQueryBase = {
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  sortDir: z.enum(['asc', 'desc']).optional(),
  ids: z.string().optional(),
  search: z.string().trim().min(1).max(200).optional(),
}

// --- Sections ---

/**
 * A section's discipline (any-discipline spec REQ-AD01; #1501): any short text here, so the commands answer an id
 * outside `DISCIPLINE_IDS` with 422 `section_discipline_unknown` at the field.
 */
const disciplineSchema = z.string().trim().min(1).max(40)

/**
 * A section's words for people (section vocabulary spec REQ-SV11; #1740): null = the discipline's default; any short
 * text here, so the commands answer an id outside `VOCABULARY_IDS` with 422 `section_vocabulary_unknown` at the field.
 */
const sectionVocabularySchema = z.string().trim().min(1).max(40).nullable()

const sectionFields = {
  name: sectionNameSchema,
  description: nullableText(4000).optional(),
  isActive: z.boolean().optional(),
  discipline: disciplineSchema.optional(),
  vocabulary: sectionVocabularySchema.optional(),
}

export const sectionCreateSchema = z.object(sectionFields).strict()

export const sectionUpdateSchema = z
  .object({
    id: z.uuid(),
    name: sectionNameSchema.optional(),
    description: sectionFields.description,
    isActive: z.boolean().optional(),
    discipline: disciplineSchema.optional(),
    vocabulary: sectionVocabularySchema.optional(),
  })
  .strict()

export const sectionDeleteSchema = z.object({ id: z.uuid() }).strict()

/**
 * Body of `PUT /api/club_core/sections/{id}/public` (#29): the section's public fields, written by the club
 * administrator or the section's coordinator (`club_core.sections.public_content`).
 */
export const sectionPublicUpdateSchema = z
  .object({
    id: z.uuid(),
    isPublic: z.boolean().optional(),
    publicSlug: nullableSlug.optional(),
    publicDescription: nullableText(8000).optional(),
    publicConditions: nullableText(8000).optional(),
    publicContactName: nullableText(200).optional(),
    publicContactEmail: nullableEmail.optional(),
    publicContactPhone: nullableText(50).optional(),
    shortDescription: nullableText(160).optional(),
    acceptsApplications: z.boolean().optional(),
  })
  .strict()

/** The target of a logo command: the club, or one section. */
export const logoTargetSchema = z.discriminatedUnion('target', [
  z.object({ target: z.literal('club') }).strict(),
  z.object({ target: z.literal('section'), sectionId: z.uuid() }).strict(),
])

/** The fields of a material upload (the file itself travels next to the command input). */
export const materialCreateSchema = z
  .object({
    sectionId: z.uuid(),
    title: nameSchema,
    isPublic: z.boolean().default(false),
  })
  .strict()

export const materialUpdateSchema = z
  .object({
    id: z.uuid(),
    sectionId: z.uuid(),
    title: nameSchema.optional(),
    isPublic: z.boolean().optional(),
  })
  .strict()

export const materialDeleteSchema = z.object({ id: z.uuid(), sectionId: z.uuid() }).strict()

export const sectionListQuerySchema = z.object({
  ...listQueryBase,
  sortField: z.enum(['name', 'createdAt', 'updatedAt']).optional(),
  isActive: z.enum(['true', 'false']).optional(),
})

// --- Places ---

const coordinateSchema = (limit: number) => z.number().min(-limit).max(limit).nullable()

/**
 * The shape of a place's opening hours (facilities spec DD-41): seasons `MM-DD`–`MM-DD` with per-weekday windows
 * `HH:MM`. Only the shape is checked here; ordered windows, overlaps and seasons covering a date twice are the rule of
 * `openingHoursProblem` (`@vereino/core`), which the place commands answer with 422 `place_opening_hours_invalid`.
 */
const wallTimeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$|^24:00$/)
const monthDaySchema = z.string().regex(/^\d{2}-\d{2}$/)
export const openingHoursSchema = z
  .object({
    seasons: z
      .array(
        z
          .object({
            from: monthDaySchema,
            to: monthDaySchema,
            windows: z
              .array(
                z
                  .object({ weekday: z.number().int().min(1).max(7), from: wallTimeSchema, to: wallTimeSchema })
                  .strict(),
              )
              .max(50),
          })
          .strict(),
      )
      .max(12),
  })
  .strict()

const placeFields = {
  parentPlaceId: z.uuid().nullable().optional(),
  kind: z.enum(PLACE_KINDS),
  name: nameSchema,
  surface: nullableText(200).optional(),
  address: nullableText(500).optional(),
  geoLat: coordinateSchema(90).optional(),
  geoLng: coordinateSchema(180).optional(),
  description: nullableText(4000).optional(),
  ownerInstitutionId: z.uuid().nullable().optional(),
  managedByClub: z.boolean().optional(),
  isExternal: z.boolean().optional(),
  rentedByClub: z.boolean().optional(),
  capacityGroups: z.number().int().min(1).max(100).optional(),
  contacts: placeContactsSchema.nullable().optional(),
  openingHours: openingHoursSchema.nullable().optional(),
  isActive: z.boolean().optional(),
  /** The place's rules as plain text (UX parity spec, REQ-U03). */
  regulationsText: nullableText(20000).optional(),
  /** The public calendar (DD-23, DD-29; #124): the slug, the switch and whether guests may request a booking. */
  publicSlug: nullableSlug.optional(),
  isPublicSchedule: z.boolean().optional(),
  acceptsOnlineRequests: z.boolean().optional(),
}

export const placeCreateSchema = z.object(placeFields).strict()

/**
 * `club_core.places.add_external` (club events spec REQ-T06, DD-T08; #377): the four fields a coordinator may set on a
 * place added from a club event form; every other field takes its default in the command.
 */
export const placeAddExternalSchema = z
  .object({
    name: z.string().trim().min(EXTERNAL_PLACE_NAME_MIN).max(EXTERNAL_PLACE_NAME_MAX),
    address: z.string().trim().min(EXTERNAL_PLACE_ADDRESS_MIN).max(EXTERNAL_PLACE_ADDRESS_MAX),
    kind: z.enum(PLACE_KINDS).default(EXTERNAL_PLACE_DEFAULT_KIND),
    ownerInstitutionId: z.uuid().nullable().optional(),
  })
  .strict()

export const placeUpdateSchema = z
  .object({ ...placeFields, id: z.uuid(), kind: placeFields.kind.optional(), name: nameSchema.optional() })
  .strict()

export const placeDeleteSchema = z.object({ id: z.uuid() }).strict()

export const placeListQuerySchema = z.object({
  ...listQueryBase,
  sortField: z.enum(['name', 'kind', 'createdAt', 'updatedAt']).optional(),
  kind: z.enum(PLACE_KINDS).optional(),
  parentPlaceId: z.uuid().optional(),
  isActive: z.enum(['true', 'false']).optional(),
})

/** A place file upload (UX parity spec, REQ-U03): the file itself travels next to the command input. */
export const placeFileAddSchema = z.object({ placeId: z.uuid(), kind: z.enum(PLACE_FILE_KINDS) }).strict()

export const placeFileDeleteSchema = z.object({ id: z.uuid(), placeId: z.uuid() }).strict()

// --- Institutions ---

const institutionFields = {
  name: nameSchema,
  type: z.enum(INSTITUTION_TYPES),
  address: nullableText(500).optional(),
  contactName: nullableText(200).optional(),
  contactPhone: nullableText(50).optional(),
  contactEmail: nullableEmail.optional(),
  bankAccount: nullableText(64).optional(),
  notes: nullableText(4000).optional(),
}

export const institutionCreateSchema = z.object(institutionFields).strict()

export const institutionUpdateSchema = z
  .object({
    ...institutionFields,
    id: z.uuid(),
    name: nameSchema.optional(),
    type: institutionFields.type.optional(),
  })
  .strict()

export const institutionDeleteSchema = z.object({ id: z.uuid() }).strict()

export const institutionListQuerySchema = z.object({
  ...listQueryBase,
  sortField: z.enum(['name', 'type', 'createdAt', 'updatedAt']).optional(),
  type: z.enum(INSTITUTION_TYPES).optional(),
})

// --- Contracts (#96) ---

// The client forms import this file, so it cannot import `@/modules/foundation` (server code). These mirror the
// foundation's `validityShape` / `refineValidity`: the coded issue still answers 422 `validity_inverted`.
const calendarDate = z.string().refine(isCalendarDate, { error: 'Expected a YYYY-MM-DD date' })
const validityShape = { validFrom: calendarDate, validTo: calendarDate.nullable().optional() }

function refineValidity(value: { validFrom: string; validTo?: string | null }, ctx: z.RefinementCtx): void {
  if (!isInvertedPeriod(value.validFrom, value.validTo)) return
  ctx.addIssue({
    code: 'custom',
    path: ['validTo'],
    message: 'validity_inverted',
    params: { errorCode: 'validity_inverted' },
  })
}

/** A rate in whole grosz, 0 – 1 000 000 zł. */
const rateSchema = z.number().int().min(0).max(MAX_RATE_GROSZ)

/**
 * A contract's terms: a coach's rates in grosz, or the rental terms of a management agreement (facilities parity spec
 * DD-R10; #284). Every term is optional here; the command keeps the club model's rates for a coach and requires each of
 * them, checks the payment days of a management agreement (a whole number 0–60) — both 422 `contract_terms_invalid` at
 * the field — and stores no terms for the other kinds.
 */
export const contractTermsSchema = z
  .object({
    baseMonthly: rateSchema.optional(),
    unitRate: rateSchema.optional(),
    matchRate: rateSchema.optional(),
    travelRate: rateSchema.optional(),
    sessionAmount: rateSchema.optional(),
    tripAmount: rateSchema.optional(),
    paymentDeadlineDays: z.number().nullable().optional(),
    autoExpireUnpaid: z.boolean().nullable().optional(),
  } satisfies Record<CoachTermField | FacilityTermField, z.ZodType>)
  .strict()

export const contractCreateSchema = z
  .object({
    partyType: z.enum(CONTRACT_PARTY_TYPES),
    partyId: z.uuid(),
    kind: z.enum(CONTRACT_KINDS),
    ...validityShape,
    terms: contractTermsSchema.nullable().optional(),
    /** Free text of the club administrator, any kind (#1879). */
    notes: nullableText(4000).optional(),
  })
  .strict()
  .superRefine(refineValidity)

/** The party and the kind are fixed once a contract exists; an edit changes its period, terms and notes. */
export const contractUpdateSchema = z
  .object({
    id: z.uuid(),
    ...validityShape,
    terms: contractTermsSchema.nullable().optional(),
    notes: nullableText(4000).optional(),
  })
  .strict()
  .superRefine(refineValidity)

export const contractDeleteSchema = z.object({ id: z.uuid() }).strict()

export const contractListQuerySchema = z.object({
  ...listQueryBase,
  sortField: z.enum(['validFrom', 'validTo', 'kind', 'createdAt', 'updatedAt']).optional(),
  kind: z.enum(CONTRACT_KINDS).optional(),
  partyId: z.uuid().optional(),
  /** The contracts of one institution (navigation spec REQ-N12, B-07; #262); a malformed id answers 400. */
  institutionId: z.uuid().optional(),
})

export type ContractCreateInput = z.output<typeof contractCreateSchema>
export type ContractUpdateInput = z.output<typeof contractUpdateSchema>

export type SectionCreateInput = z.output<typeof sectionCreateSchema>
export type SectionUpdateInput = z.output<typeof sectionUpdateSchema>
export type SectionPublicUpdateInput = z.output<typeof sectionPublicUpdateSchema>
export type LogoTarget = z.output<typeof logoTargetSchema>
export type PlaceCreateInput = z.output<typeof placeCreateSchema>
export type PlaceAddExternalInput = z.output<typeof placeAddExternalSchema>
export type PlaceUpdateInput = z.output<typeof placeUpdateSchema>
export type InstitutionCreateInput = z.output<typeof institutionCreateSchema>
export type InstitutionUpdateInput = z.output<typeof institutionUpdateSchema>

// ---------------------------------------------------------------------------------------------------------------------
// The club access state (club access state spec *API, Command, and Error Contracts*, REQ-AS01; #1529)

const accessDate = z.string().refine(isCalendarDate, { error: 'Expected a calendar date (YYYY-MM-DD)' })

/**
 * A restriction: the stage with its three dates, all set together (a partial set fails the parse, 422), and its
 * optional cause (absent = `pilot_ended`, #1953).
 */
export const accessRestrictionSchema = z
  .object({
    stage: z.enum(RESTRICTION_STAGES),
    cause: z.enum(RESTRICTION_CAUSES).optional(),
    startedOn: accessDate,
    readOnlyFrom: accessDate,
    deletionDate: accessDate,
  })
  .strict()

export const accessStateInputSchema = z
  .object({
    status: z.enum(ACCESS_STATUSES),
    termEndsOn: accessDate.nullable(),
    firstPaidMonth: accessDate.nullable(),
    priceGuaranteedUntil: accessDate.nullable(),
    contactEmail: z.email().max(320).nullable(),
    restriction: accessRestrictionSchema.nullable(),
  })
  .strict()

/**
 * `club_core.access_state.set`: the writer's module id and the new state (null clears it). `notify: false` stores the
 * state without deciding the due club notices (a writer's sync right after an operator decision; the daily sync
 * sends them), so the notices keep their daily rhythm.
 */
export const accessStateSetSchema = z
  .object({
    source: z
      .string()
      .regex(/^[a-z][a-z0-9_]*$/)
      .max(64),
    state: accessStateInputSchema.nullable(),
    notify: z.boolean().optional(),
  })
  .strict()

export type AccessStateSetInput = z.output<typeof accessStateSetSchema>
