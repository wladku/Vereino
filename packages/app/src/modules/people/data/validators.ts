// Request schemas of `people`, shared by routes (OpenAPI) and commands. Public schemas never accept tenant or
// organization ids (`.strict()` rejects them).
import { z } from 'zod'
import { calendarDateSchema, refineValidity, validityShape } from '@/modules/foundation'
import { IMPORT_BULK_ACTIONS } from '../lib/import-bulk-decisions'
import { IMPORT_FIELDS, type ImportField } from '../lib/import-mapping'
import { IMPORT_CLASSIFICATIONS, IMPORT_DECISIONS } from '../lib/import-rules'
import { CONSENT_NOTE_MAX, CONSENT_NOTE_MIN } from '../lib/image-consent'
import { GUARDIAN_RELATIONS, type ConsentKind } from '../lib/people-rules'
import { PERSON_ATTENTION_FILTERS, PERSON_FILTER_ROLES, PERSON_LIST_VIEWS } from '../lib/person-list-filters'
import { MAX_AGE_YEARS } from '@vereino/core'

const nameSchema = z.string().trim().min(1).max(200)
const localeSchema = z.string().regex(/^[a-z]{2,3}(-[A-Z]{2})?$/)
const emailSchema = z.email().max(320)
const peselSchema = z.string().trim().max(32)
const phoneSchema = z.string().trim().max(50)
const notesSchema = z.string().max(4000)
/** An identifier from an import file for a person without a PESEL (#28). */
const externalIdSchema = z.string().trim().min(1).max(100)

export const ASSIGNABLE_ROLES = ['club_admin', 'coordinator', 'coach', 'facility_operator', 'treasurer'] as const

const personFields = {
  firstName: nameSchema,
  lastName: nameSchema,
  preferredLocale: localeSchema.nullable().optional(),
  birthDate: calendarDateSchema.nullable().optional(),
  email: emailSchema.nullable().optional(),
  phone: phoneSchema.nullable().optional(),
  notes: notesSchema.nullable().optional(),
  pesel: peselSchema.nullable().optional(),
  externalId: externalIdSchema.nullable().optional(),
}

export const personCreateSchema = z.object(personFields).strict()

/**
 * `POST /api/people/persons/duplicates` (#2098): what a person form being filled in knows. The e-mail is plain text, not
 * an address check: a value still being typed simply matches nobody.
 */
export const personDuplicatePreviewSchema = z
  .object({
    firstName: z.string().trim().max(200).default(''),
    lastName: z.string().trim().max(200).default(''),
    birthDate: calendarDateSchema.nullable().optional(),
    email: z.string().trim().max(320).nullable().optional(),
    phone: phoneSchema.nullable().optional(),
  })
  .strict()

export const personUpdateSchema = z
  .object({
    id: z.uuid(),
    firstName: nameSchema.optional(),
    lastName: nameSchema.optional(),
    preferredLocale: personFields.preferredLocale,
    birthDate: personFields.birthDate,
    email: personFields.email,
    phone: personFields.phone,
    notes: personFields.notes,
    pesel: personFields.pesel,
    externalId: personFields.externalId,
    /** The lock token in the body (S5.2), for a caller without the platform header: the import commit. */
    expectedUpdatedAt: z.string().max(64).optional(),
  })
  .strict()

export const roleAssignmentCreateSchema = z
  .object({
    personId: z.uuid(),
    role: z.enum(ASSIGNABLE_ROLES),
    sectionId: z.uuid().nullable().optional(),
    /** The facility attendant's place (#126); required for `facility_operator`, refused for the other roles. */
    placeId: z.uuid().nullable().optional(),
    ...validityShape,
  })
  .strict()
  .superRefine(refineValidity)

export const roleAssignmentUpdateSchema = z
  .object({
    id: z.uuid(),
    role: z.enum(ASSIGNABLE_ROLES).optional(),
    sectionId: z.uuid().nullable().optional(),
    placeId: z.uuid().nullable().optional(),
    validFrom: calendarDateSchema.optional(),
    validTo: calendarDateSchema.nullable().optional(),
  })
  .strict()

/** Ends an assignment: `validTo` is its last active day (default: today in the club zone). */
export const roleAssignmentEndSchema = z
  .object({
    id: z.uuid(),
    validTo: calendarDateSchema.optional(),
  })
  .strict()

const relationSchema = z.enum(GUARDIAN_RELATIONS)

/** The requested consent states: true grants, false withdraws, an absent key keeps the consent as it is. */
export const consentChangesSchema = z
  .object({
    regulations: z.boolean().optional(),
    image: z.boolean().optional(),
    trips: z.boolean().optional(),
    medical: z.boolean().optional(),
  } satisfies Record<ConsentKind, z.ZodOptional<z.ZodBoolean>>)
  .strict()

/**
 * A staff withdrawal's note (event photos spec BR-I05, #871): whose request the withdrawal records, 2–200 characters;
 * stored encrypted on the consent event.
 */
export const consentNoteSchema = z.string().trim().min(CONSENT_NOTE_MIN).max(CONSENT_NOTE_MAX)

export const guardianshipCreateSchema = z
  .object({
    guardianPersonId: z.uuid(),
    wardPersonId: z.uuid(),
    relation: relationSchema.default('parent'),
    isPrimaryPayer: z.boolean().default(false),
    consents: consentChangesSchema.optional(),
    ...validityShape,
  })
  .strict()
  .superRefine(refineValidity)

export const guardianshipUpdateSchema = z
  .object({
    id: z.uuid(),
    relation: relationSchema.optional(),
    isPrimaryPayer: z.boolean().optional(),
    consents: consentChangesSchema.optional(),
    note: consentNoteSchema.optional(),
    validFrom: calendarDateSchema.optional(),
    validTo: calendarDateSchema.nullable().optional(),
  })
  .strict()

/** Ends a guardianship: `validTo` is its last active day (default: today in the club zone). */
export const guardianshipEndSchema = z
  .object({
    id: z.uuid(),
    validTo: calendarDateSchema.optional(),
  })
  .strict()

/**
 * An adult participant's change of their own consents, or the administrator's for the person `id` (people life-cycle
 * spec REQ-L10; #309). Without `id` the target is the caller's own person; the lock token travels in the platform header.
 */
export const ownConsentsSchema = z
  .object({
    id: z.uuid().optional(),
    changes: consentChangesSchema,
    note: consentNoteSchema.optional(),
  })
  .strict()

/**
 * `people.persons.medical.set` (#682): the sports medical certificate's "valid until" date, null to clear it. The
 * person's lock token travels in the platform optimistic-lock header.
 */
export const medicalSetSchema = z
  .object({
    id: z.uuid(),
    validUntil: calendarDateSchema.nullable(),
  })
  .strict()

/** A guardian's (or the administrator's) change of the consents (club spec glossary *Consents*). */
export const guardianshipConsentsSchema = z
  .object({
    id: z.uuid(),
    consents: consentChangesSchema,
    note: consentNoteSchema.optional(),
  })
  .strict()

/**
 * `PUT /api/people/me` (`people.persons.update_self`; club spec API table): the member's own interface language
 * (null = the club default), contact details and the three consents (`true` gives, `false` withdraws, absent keeps):
 * the guardian's two and the instructor's `publishNameConsent` (#91); the lock token travels in the platform header.
 */
export const selfUpdateSchema = z
  .object({
    preferredLocale: localeSchema.nullable().optional(),
    phone: phoneSchema.nullable().optional(),
    email: emailSchema.nullable().optional(),
    shareContactWithCoaches: z.boolean().optional(),
    sharePresenceWithGuardians: z.boolean().optional(),
    publishNameConsent: z.boolean().optional(),
    joinLifts: z.boolean().optional(),
  })
  .strict()

export const createAccountSchema = z
  .object({
    id: z.uuid(),
    email: emailSchema,
    /** Set only by `people.invitations.bulk_invite` (#1846), for the audit entry; the route never passes it. */
    bulk: z.literal(true).optional(),
  })
  .strict()

/**
 * `people.invitations.bulk_invite` (family invitations spec phase 1; #1846): the selection (neither = the whole club)
 * and the previewed ids; more than 50 ids answer 400 `bulk_invitation_too_many_ids` in the command.
 */
export const bulkInvitationSendSchema = z
  .object({
    groupId: z.uuid().nullish(),
    sectionId: z.uuid().nullish(),
    personIds: z.array(z.uuid()).min(1).max(1000),
  })
  .strict()

/** `people.persons.resend_invitation` and `people.persons.close_account` (#303): the person only. */
export const personAccountSchema = z.object({ id: z.uuid() }).strict()

/** `people.persons.update_account` (#303): a new login e-mail and/or the block flag, at least one of them. */
export const updateAccountSchema = z
  .object({
    id: z.uuid(),
    email: emailSchema.optional(),
    blocked: z.boolean().optional(),
  })
  .strict()
  .refine((value) => value.email !== undefined || value.blocked !== undefined, {
    error: 'email or blocked is required',
    path: ['email'],
  })

/** Input of the job command; `today` is accepted only from the CLI and the worker (no HTTP route). */
export const syncRolesJobSchema = z.object({ today: calendarDateSchema.optional() }).strict()

/**
 * Input of the life-cycle job `people.persons.life_cycle` (people life-cycle spec REQ-L06, REQ-L07; #310): the club day
 * to run as (default: today in the club zone) and `dryRun`, which counts what a run would do and changes nothing (only the audit entry of the run is written).
 */
export const lifeCycleJobSchema = z
  .object({ today: calendarDateSchema.optional(), dryRun: z.boolean().optional() })
  .strict()

/** Input of the daily `people:medical-reminders` job (#682): the club's date for a test or a catch-up run, a dry run. */
export const medicalRemindersJobSchema = z
  .object({ today: calendarDateSchema.optional(), dryRun: z.boolean().optional() })
  .strict()

/**
 * Input of the daily `people:invitation-reminders` job `people.invitations.remind` (family invitations spec REQ-FI05;
 * #1848): a dry run counts the due reminders and sends nothing.
 */
export const invitationRemindersJobSchema = z.object({ dryRun: z.boolean().optional() }).strict()

/** Input of the first-administrator bootstrap (CLI only). */
export const bootstrapAdminSchema = z
  .object({
    userId: z.uuid(),
    firstName: nameSchema,
    lastName: nameSchema,
    email: emailSchema.optional(),
    validFrom: calendarDateSchema.optional(),
  })
  .strict()

export const personListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  sortField: z.enum(['createdAt', 'updatedAt']).optional(),
  sortDir: z.enum(['asc', 'desc']).optional(),
  ids: z.string().optional(),
  lastName: z.string().trim().min(1).max(200).optional(),
  hasAccount: z.enum(['true', 'false']).optional(),
  // UX parity spec REQ-U01 (B-09): the perspective, a first- or last-name search, and the filters. `ageFrom` ≤ `ageTo`
  // is checked by the route (400 `people_filter_age_range`): the CRUD OpenAPI factory extends this schema, which zod
  // refuses for a refined object.
  view: z.enum(PERSON_LIST_VIEWS).optional(),
  search: z.string().trim().min(2).max(80).optional(),
  sectionId: z.uuid().optional(),
  groupId: z.uuid().optional(),
  role: z.enum(PERSON_FILTER_ROLES).optional(),
  ageFrom: z.coerce.number().int().min(0).max(MAX_AGE_YEARS).optional(),
  ageTo: z.coerce.number().int().min(0).max(MAX_AGE_YEARS).optional(),
  // People life-cycle spec B-09 "Needs attention" (#309, #310): every value needs `people.manage` (403 otherwise).
  attention: z.enum(PERSON_ATTENTION_FILTERS).optional(),
})

export const roleAssignmentListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  sortField: z.enum(['createdAt', 'updatedAt', 'validFrom']).optional(),
  sortDir: z.enum(['asc', 'desc']).optional(),
  ids: z.string().optional(),
  personId: z.uuid().optional(),
  sectionId: z.uuid().optional(),
  role: z.enum(ASSIGNABLE_ROLES).optional(),
})

export const guardianshipListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  sortField: z.enum(['createdAt', 'updatedAt', 'validFrom']).optional(),
  sortDir: z.enum(['asc', 'desc']).optional(),
  ids: z.string().optional(),
  /** Guardianships in which the person is the guardian or the ward. */
  personId: z.uuid().optional(),
  guardianPersonId: z.uuid().optional(),
  wardPersonId: z.uuid().optional(),
})

export type PersonCreateInput = z.output<typeof personCreateSchema>
export type PersonUpdateInput = z.output<typeof personUpdateSchema>
export type SelfUpdateInput = z.output<typeof selfUpdateSchema>
export type RoleAssignmentCreateInput = z.output<typeof roleAssignmentCreateSchema>
export type RoleAssignmentUpdateInput = z.output<typeof roleAssignmentUpdateSchema>

// --- Bulk import (club spec REQ-036, DD-38; #28) ---------------------------------------------------------------

/** Field → 0-based column of the file's header (`lib/import-mapping.ts`); unknown fields are refused. */
export const importMappingSchema = z
  .object(
    Object.fromEntries(IMPORT_FIELDS.map((field) => [field, z.number().int().min(0).max(1000).optional()])) as Record<
      ImportField,
      z.ZodOptional<z.ZodNumber>
    >,
  )
  .strict()

/** `people.imports.create`: the mapping as JSON text next to the multipart `file`. */
export const importCreateSchema = z.object({ mapping: importMappingSchema }).strict()

/** `people.imports.decide_row`: one decision on a staged row (the row's lock token in the platform header). */
export const importRowRefSchema = z.object({ importId: z.uuid(), rowId: z.uuid() }).strict()

export const importDecisionSchema = importRowRefSchema
  .extend({ action: z.enum(IMPORT_DECISIONS), personId: z.uuid().optional() })
  .strict()
  .refine((value) => (value.action === 'match') === (value.personId !== undefined), {
    error: 'personId is required for match and only for match',
    path: ['personId'],
  })

/** `people.imports.commit` and `people.imports.cancel`: the import (its lock token in the platform header). */
export const importActionSchema = z.object({ id: z.uuid() }).strict()

/**
 * `people.imports.decide_all` (#1796): one decision for every `review` row still waiting for one (the import's lock
 * token in the platform header); `create` leaves the rows with a possible match for a manual decision.
 */
export const importBulkDecisionSchema = z.object({ id: z.uuid(), action: z.enum(IMPORT_BULK_ACTIONS) }).strict()

/** `people.imports.purge` (the `people:purge-import-rows` job); `now` only from the CLI and the worker. */
export const importPurgeJobSchema = z.object({ now: z.iso.datetime().optional() }).strict()

export const importListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(['previewed', 'committed', 'cancelled', 'undone']).optional(),
})

export const importRowListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  classification: z.enum(IMPORT_CLASSIFICATIONS).optional(),
  /** Only the rows that still need a decision. */
  pending: z.enum(['true', 'false']).optional(),
})

// --- Leaving the club (people life-cycle spec REQ-L03, *API* rows; phase L4, #306) ---

/** At most this many persons leave in one departure or one member's request (a family). */
export const DEPARTURE_MAX_PERSONS = 20
const departurePersonIds = z.array(z.uuid()).min(1).max(DEPARTURE_MAX_PERSONS)
const departureNoteSchema = z.string().trim().max(1000)

/** `POST /api/people/departures/preview`. */
export const departurePreviewSchema = z.object({ personIds: departurePersonIds, lastDay: calendarDateSchema }).strict()

/** `people.persons.depart` (`POST /api/people/departures`). */
export const departureSchema = z
  .object({
    personIds: departurePersonIds,
    lastDay: calendarDateSchema,
    previewToken: z.string().min(1).max(200),
    nextPayer: z
      .array(z.object({ wardPersonId: z.uuid(), guardianPersonId: z.uuid() }).strict())
      .max(DEPARTURE_MAX_PERSONS)
      .optional(),
    // Phase L5 (#307): per group of a leaving coach, the coach who takes the sessions over, or null to leave them
    // without a coach.
    handOver: z
      .array(z.object({ groupId: z.uuid(), toPersonId: z.uuid().nullable() }).strict())
      .max(100)
      .optional(),
    requestBatchId: z.uuid().optional(),
  })
  .strict()

/** `people.persons.return` (`POST /api/people/persons/{id}/return`). */
export const personReturnSchema = z.object({ id: z.uuid() }).strict()

/**
 * `people.persons.anonymize` (`POST /api/people/persons/{id}/anonymize`, REQ-L05; #308): the recorded erasure request
 * and the person's last name typed to confirm.
 */
export const personAnonymizeSchema = z
  .object({ id: z.uuid(), requestId: z.uuid(), confirmLastName: z.string().max(200) })
  .strict()

/**
 * `people.persons.anonymize` by the retention sweep (club spec REQ-041; #471): job scope only (`system_job`), so no
 * HTTP route can send it; the command checks the retention rule instead of a request and a typed name.
 */
export const personRetentionAnonymizeSchema = z.object({ id: z.uuid(), reason: z.literal('retention_sweep') }).strict()

/**
 * The sweep's job input (`people:retention-sweep`, CLI `people retention-sweep`). `today` is accepted only with
 * `dryRun`: the anonymisation checks every candidate again against the club's real date, so a real run on another day
 * would only report false failures (#564).
 */
export const retentionSweepJobSchema = z
  .object({ today: calendarDateSchema.optional(), dryRun: z.boolean().optional() })
  .strict()
  .refine((value) => value.today === undefined || value.dryRun === true, {
    error: 'today is accepted only with dryRun',
    path: ['today'],
  })

/** `people.persons.delete` (`DELETE /api/people/persons/{id}`, REQ-L05; #308). */
export const personDeleteSchema = z.object({ id: z.uuid() }).strict()

/** `POST /api/people/me/departure-requests`: the member names themself and/or their wards. */
export const memberDepartureRequestSchema = z
  .object({
    subjectPersonIds: departurePersonIds,
    lastDay: calendarDateSchema.optional(),
    erasure: z.boolean().default(false),
    note: departureNoteSchema.optional(),
  })
  .strict()

/** `DELETE /api/people/me/departure-requests/{batchId}`: the member withdraws their open request. */
export const withdrawDepartureRequestSchema = z.object({ batchId: z.uuid() }).strict()

/**
 * `DELETE /api/people/me/account` (Google Play spec DD-GP06, #1192): the typed phrase and the erasure tick; the user,
 * the person and the scope come only from the session. The phrase itself is checked by the command
 * (`account_delete_confirm`).
 */
export const selfDeleteAccountSchema = z
  .object({ confirm: z.string().max(20), requestErasure: z.boolean().default(false) })
  .strict()

/** `POST /api/people/departure-requests`: the administrator records a letter or the club's own decision. */
export const recordDepartureRequestSchema = z
  .object({
    subjectPersonId: z.uuid(),
    requesterKind: z.enum(['self', 'guardian', 'club']),
    lastDay: calendarDateSchema.optional(),
    erasure: z.boolean().default(false),
    note: departureNoteSchema.optional(),
  })
  .strict()

/** `PUT /api/people/departure-requests`: the administrator declines an open request with a reason. */
export const declineDepartureRequestSchema = z
  .object({ id: z.uuid(), reason: z.string().trim().min(1).max(1000) })
  .strict()

/** `GET /api/people/departure-requests`. */
export const departureRequestListQuerySchema = z
  .object({
    status: z.enum(['open', 'done', 'declined']).optional(),
    subjectPersonId: z.uuid().optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict()
