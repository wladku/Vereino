// Request schemas of `facilities` (#121), shared by routes (OpenAPI) and commands. Public schemas never accept tenant
// or organization ids (`.strict()` rejects them). The schemas check the shape only; the business rules — time order,
// the 90-minute window, opening hours, overlaps, seasons — are checked in the commands and answer 422 or 409 with a
// code (`.ai/lessons/business-rule-422-not-in-zod-schema.md`). Wall times are club-zone `HH:mm` (or `HH:mm:ss`).
import { z } from 'zod'
import { calendarDateSchema, refineValidity, validityShape } from '@/modules/foundation'
import { CLOSURE_REASONS } from '../lib/closures'
import { INCIDENT_ACTIONS, INCIDENT_INVOLVED_MAX_LENGTH, INCIDENT_KINDS } from '../lib/incidents'
import { PURPOSE_MAX_LENGTH, PURPOSE_MIN_LENGTH } from '../lib/internal-bookings'
import { HEADCOUNT_MAX, LOG_TEXT_MAX_LENGTH } from '../lib/logs'
import {
  MAINTENANCE_KINDS,
  MAINTENANCE_RESPONSIBLE,
  MAINTENANCE_SCHEDULE_TYPES,
  MAINTENANCE_STATUSES,
} from '../lib/maintenance'
import {
  BILLING_ADDRESS_MAX_LENGTH,
  BILLING_MONTH_PATTERN,
  BILLING_NAME_MAX_LENGTH,
  BILLING_TAX_ID_MAX_LENGTH,
} from '../lib/billing'
import { RENTER_CATEGORIES } from '../lib/rates'
import { RENTER_SEARCH_MAX, RENTER_SEARCH_MIN } from '../lib/renters'
import {
  APPROVAL_NOTE_MAX_LENGTH,
  REJECT_REASON_MAX_LENGTH,
  REJECT_REASON_MIN_LENGTH,
  REQUESTER_NAME_MAX_LENGTH,
  REQUESTER_NAME_MIN_LENGTH,
  REQUEST_PURPOSE_MAX_LENGTH,
} from '../lib/request-form'
import {
  ENTRY_BAN_SUBJECT_TYPES,
  RENTAL_STATUSES,
  RENTAL_TABS,
  RENTER_TYPES,
  STAFF_REQUESTED_VIA,
} from '../lib/rentals'
import { RENTAL_VIEWS } from '../lib/rental-record'
import { MAX_ZONE_PRIORITY, ZONES, ZONE_SOURCES } from '../lib/zones'

const wallTimeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$|^24:00(?::00)?$/)
const weekdaySchema = z.number().int().min(1).max(7)
const instantSchema = z.iso.datetime({ offset: true })
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional()

const listQueryBase = {
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  sortDir: z.enum(['asc', 'desc']).optional(),
  ids: z.string().optional(),
}

// --- Zone rules ---

const zoneRuleShape = {
  placeId: z.uuid(),
  weekdays: z.array(weekdaySchema).min(1).max(7),
  timeFrom: wallTimeSchema,
  timeTo: wallTimeSchema,
  zone: z.enum(ZONES),
  priority: z.number().int().min(1).max(MAX_ZONE_PRIORITY),
  source: z.enum(ZONE_SOURCES).optional(),
  ...validityShape,
}

export const zoneRuleCreateSchema = z.object(zoneRuleShape).strict().superRefine(refineValidity)

export const zoneRuleUpdateSchema = z
  .object({
    id: z.uuid(),
    weekdays: zoneRuleShape.weekdays.optional(),
    timeFrom: wallTimeSchema.optional(),
    timeTo: wallTimeSchema.optional(),
    zone: zoneRuleShape.zone.optional(),
    priority: zoneRuleShape.priority.optional(),
    validFrom: calendarDateSchema.optional(),
    validTo: calendarDateSchema.nullable().optional(),
  })
  .strict()

export const zoneRuleDeleteSchema = z.object({ id: z.uuid() }).strict()

export const zoneRuleListQuerySchema = z.object({
  ...listQueryBase,
  sortField: z.enum(['priority', 'validFrom', 'createdAt', 'updatedAt']).optional(),
  placeId: z.uuid().optional(),
  zone: z.enum(ZONES).optional(),
  source: z.enum(ZONE_SOURCES).optional(),
})

/**
 * `POST /api/facilities/zone-rules/bulk` (REQ-029): the same hours for several days, or different hours per day, for
 * one or more places. `weekdays` are the days "replace" clears (default: the days of the windows); a day in
 * `weekdays` without a window only removes its availability.
 */
export const availabilityBulkSchema = z
  .object({
    placeIds: z.array(z.uuid()).min(1).max(20),
    mode: z.enum(['replace', 'append']).default('replace'),
    validFrom: calendarDateSchema,
    validTo: calendarDateSchema.nullable().optional(),
    weekdays: z.array(weekdaySchema).max(7).optional(),
    windows: z.array(z.object({ weekday: weekdaySchema, from: wallTimeSchema, to: wallTimeSchema }).strict()).max(21),
  })
  .strict()
  .superRefine(refineValidity)

// --- Closures ---

const closureShape = {
  placeId: z.uuid(),
  startsAt: instantSchema,
  endsAt: instantSchema,
  reason: z.enum(CLOSURE_REASONS),
  note: optionalText(2000),
}

export const closureCreateSchema = z.object(closureShape).strict()

export const closureUpdateSchema = z
  .object({
    id: z.uuid(),
    placeId: closureShape.placeId.optional(),
    startsAt: instantSchema.optional(),
    endsAt: instantSchema.optional(),
    reason: closureShape.reason.optional(),
    note: optionalText(2000),
  })
  .strict()

export const closureDeleteSchema = z.object({ id: z.uuid() }).strict()

export const closureListQuerySchema = z.object({
  ...listQueryBase,
  sortField: z.enum(['startsAt', 'createdAt', 'updatedAt']).optional(),
  placeId: z.uuid().optional(),
  reason: z.enum(CLOSURE_REASONS).optional(),
  /** Closures that end on or after this instant (e.g. "upcoming"). */
  endsAfter: instantSchema.optional(),
})

// --- Rental rates ---

const monthDaySchema = z.string().regex(/^\d{2}-\d{2}$/)

const rateShape = {
  placeId: z.uuid(),
  renterCategory: z.enum(RENTER_CATEGORIES),
  pricePer90: z.number().int().min(0).max(100_000_000),
  seasonFrom: monthDaySchema.nullable().optional(),
  seasonTo: monthDaySchema.nullable().optional(),
  includesLighting: z.boolean().optional(),
  ...validityShape,
}

export const rentalRateCreateSchema = z.object(rateShape).strict().superRefine(refineValidity)

export const rentalRateUpdateSchema = z
  .object({
    id: z.uuid(),
    pricePer90: rateShape.pricePer90.optional(),
    seasonFrom: rateShape.seasonFrom,
    seasonTo: rateShape.seasonTo,
    includesLighting: z.boolean().optional(),
    validFrom: calendarDateSchema.optional(),
    validTo: calendarDateSchema.nullable().optional(),
  })
  .strict()

export const rentalRateDeleteSchema = z.object({ id: z.uuid() }).strict()

export const rentalRateListQuerySchema = z.object({
  ...listQueryBase,
  sortField: z.enum(['renterCategory', 'validFrom', 'createdAt', 'updatedAt']).optional(),
  placeId: z.uuid().optional(),
  renterCategory: z.enum(RENTER_CATEGORIES).optional(),
})

// --- Rentals (#122) ---

/**
 * The renter's billing details (season rentals spec REQ-SR06, #1244), all optional: the NIP checksum and "needs an
 * invoice" with a name and an address are checked by the command (422 `billing_details_invalid` at the field).
 */
const billingShape = {
  billingName: optionalText(BILLING_NAME_MAX_LENGTH),
  billingAddress: optionalText(BILLING_ADDRESS_MAX_LENGTH),
  billingTaxId: optionalText(BILLING_TAX_ID_MAX_LENGTH),
  needsInvoice: z.boolean().optional(),
}

/**
 * `POST /api/facilities/rentals` (`facilities.rentals.create`, B-24 "New rental"): a staff entry after a phone call.
 * `renterId` names the institution or person for those renter types; an unregistered renter carries its name. The
 * units (1–4), the renter and the slot are checked by the command (422 / 409 with a code).
 */
export const rentalCreateSchema = z
  .object({
    placeId: z.uuid(),
    renterType: z.enum(RENTER_TYPES),
    renterId: z.uuid().nullable().optional(),
    renterDisplayName: optionalText(200),
    renterCategory: z.enum(RENTER_CATEGORIES),
    startsAt: instantSchema,
    units: z.number().int(),
    contactName: optionalText(200),
    contactPhone: optionalText(50),
    contactEmail: z.email().max(320).nullable().optional(),
    purpose: optionalText(500),
    requestedVia: z.enum(STAFF_REQUESTED_VIA).default('phone'),
    /** "Rules accepted (by phone)": recorded with the time and the channel. */
    regulationsAccepted: z.boolean().default(false),
    notes: optionalText(2000),
    ...billingShape,
  })
  .strict()

/** `POST /api/facilities/rentals/quote`: the same slot fields, nothing saved; the renter only for the ban check. */
export const rentalQuoteSchema = z
  .object({
    placeId: z.uuid(),
    renterType: z.enum(RENTER_TYPES).optional(),
    renterId: z.uuid().nullable().optional(),
    renterCategory: z.enum(RENTER_CATEGORIES),
    startsAt: instantSchema,
    units: z.number().int(),
    /** The rental being moved, left out of the conflict check. */
    ignoreRentalId: z.uuid().optional(),
  })
  .strict()

export const rentalActionSchema = z.object({ id: z.uuid() }).strict()

export const rentalCancelSchema = z.object({ id: z.uuid(), reason: optionalText(500) }).strict()

/** A move keeps the status and the units, so only the start and the place change (another place re-quotes, #221). */
export const rentalMoveSchema = z
  .object({ id: z.uuid(), startsAt: instantSchema, placeId: z.uuid().optional() })
  .strict()

/**
 * `PUT /api/facilities/rentals` (`facilities.rentals.update`, DD-R08, #279): the contact, the purpose and the notes;
 * `renterType` + `renterId` assign a registered renter to an unregistered rental (both or neither). The lock token
 * travels in the platform optimistic-lock header.
 */
export const rentalUpdateSchema = z
  .object({
    id: z.uuid(),
    contactName: optionalText(200),
    contactPhone: optionalText(50),
    contactEmail: z.email().max(320).nullable().optional(),
    purpose: optionalText(500),
    notes: optionalText(2000),
    renterType: z.enum(ENTRY_BAN_SUBJECT_TYPES).optional(),
    renterId: z.uuid().optional(),
    ...billingShape,
  })
  .strict()

export const rentalListQuerySchema = z.object({
  ...listQueryBase,
  sortField: z.enum(['startsAt', 'amount', 'createdAt', 'updatedAt']).optional(),
  placeId: z.uuid().optional(),
  status: z.enum(RENTAL_STATUSES).optional(),
  /** B-24 tabs: `active` (requested, confirmed), `awaiting_approval` (pending approval); omitted = all. */
  tab: z.enum(Object.keys(RENTAL_TABS) as [keyof typeof RENTAL_TABS, ...Array<keyof typeof RENTAL_TABS>]).optional(),
  needsReschedule: z.enum(['true', 'false']).optional(),
  /** Rentals that end on or after / start before an instant (the calendar week). */
  endsAfter: instantSchema.optional(),
  startsBefore: instantSchema.optional(),
  /** One rental (the rental page, #279). */
  id: z.uuid().optional(),
  /** B-24 perspectives: `to_move` (flagged, still holding the slot), `unpaid` (requested, past the payment deadline). */
  view: z.enum(RENTAL_VIEWS).optional(),
  /** Rentals that start on or after `from` and before `to` (the attendant's rentals tab). */
  from: instantSchema.optional(),
  to: instantSchema.optional(),
  /** The dates of one season series (#1243). */
  seriesId: z.uuid().optional(),
})

// --- Season rental series (season rentals spec phase 1, REQ-SR01–REQ-SR03; #1243) ---
// The shape only: the pattern rules (weekdays 1–7, every 1–4 weeks, 300 days, 150 dates) answer 422 codes from the
// commands (`rental_series_pattern_invalid`, `rental_series_too_long`, `rental_series_empty`).

const seriesPatternShape = {
  placeId: z.uuid(),
  renterCategory: z.enum(RENTER_CATEGORIES),
  /** ISO weekdays, 1 = Monday … 7 = Sunday. */
  weekdays: z.array(z.number().int()).max(7),
  /** Every n-th week (1–4). */
  interval: z.number().int().default(1),
  /** Club wall time `HH:MM`. */
  startTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  units: z.number().int(),
  startsOn: calendarDateSchema,
  endsOn: calendarDateSchema,
  /** Dates the pattern hits on which no rental is wanted. */
  exdates: z.array(calendarDateSchema).max(400).default([]),
}

/** `POST /api/facilities/rental-series/quote`: every date with its result; nothing saved. */
export const rentalSeriesQuoteSchema = z
  .object({
    ...seriesPatternShape,
    renterType: z.enum(RENTER_TYPES).optional(),
    renterId: z.uuid().nullable().optional(),
  })
  .strict()

/** `POST /api/facilities/rental-series` (`facilities.rental_series.create`). */
export const rentalSeriesCreateSchema = z
  .object({
    ...seriesPatternShape,
    renterType: z.enum(RENTER_TYPES),
    renterId: z.uuid().nullable().optional(),
    renterDisplayName: optionalText(200),
    /** The dates that cannot be booked and staff accepted to skip (DD-SR02); they become exceptions. */
    skipDates: z.array(calendarDateSchema).max(400).default([]),
    contactName: optionalText(200),
    contactPhone: optionalText(50),
    contactEmail: z.email().max(320).nullable().optional(),
    purpose: optionalText(500),
    requestedVia: z.enum(STAFF_REQUESTED_VIA).default('phone'),
    regulationsAccepted: z.boolean().default(false),
    notes: optionalText(2000),
    /** The renter's billing details (REQ-SR06), copied to every date of the series. */
    ...billingShape,
  })
  .strict()

/** `POST /api/facilities/rental-series/{id}/cancel-from` (`facilities.rental_series.cancel_from`). */
export const rentalSeriesCancelFromSchema = z
  .object({ id: z.uuid(), fromDate: calendarDateSchema, reason: optionalText(500) })
  .strict()

export const RENTAL_SERIES_STATUS_FILTERS = ['active', 'ended', 'cancelled'] as const

export const rentalSeriesListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(RENTAL_SERIES_STATUS_FILTERS).optional(),
  placeId: z.uuid().optional(),
})

// --- Online requests (#125) ---

/**
 * `POST /api/facilities/public/{clubSlug}/places/{placeSlug}/requests` (P-04): the guest's form. The category is one
 * of the public ones (`municipal_club`, `external_commercial`; the winter-lighting rate is staff-only). `website` is
 * the hidden honeypot field — a filled one is refused by the command; `regulationsAccepted` must be true (422 from
 * the command, so the form shows it at the field). The units, the zone and the slot are checked by the command.
 */
export const publicRequestSchema = z
  .object({
    startsAt: instantSchema,
    units: z.number().int(),
    renterDisplayName: z.string().trim().min(REQUESTER_NAME_MIN_LENGTH).max(REQUESTER_NAME_MAX_LENGTH),
    renterCategory: z.enum(['municipal_club', 'external_commercial']),
    contactName: z.string().trim().min(2).max(200),
    contactPhone: z.string().trim().min(5).max(50),
    contactEmail: z.email().max(320),
    purpose: z.string().trim().max(REQUEST_PURPOSE_MAX_LENGTH).nullable().optional(),
    regulationsAccepted: z.boolean(),
    /** The language of the form; the e-mails are sent in it (the club's default when unsupported). */
    locale: z.string().max(10).optional(),
    website: z.string().max(500).optional(),
    ...billingShape,
  })
  .strict()

/** `POST /api/facilities/public/requests/verify` (P-05): the token in the body, never in the path (DD-44). */
export const requestVerifySchema = z.object({ token: z.string().min(1).max(200) }).strict()

/** `POST /api/facilities/public/rentals/cancel/preview` (J-R06, #286): the token from the e-mail, in the body. */
export const rentalCancelPreviewSchema = z.object({ token: z.string().min(1).max(200) }).strict()

/** `POST /api/facilities/public/rentals/cancel`: the token and the renter's explicit confirmation. */
export const rentalCancelByLinkSchema = z
  .object({ token: z.string().min(1).max(200), confirm: z.literal(true) })
  .strict()

/**
 * `POST /api/facilities/rentals/{id}/approve` (B-25): the renter — an existing institution or person, or a new
 * institution — optionally another category (the staff-only winter-lighting rate) and an amount; a changed amount
 * needs a note (422 `rental_amount_note_required` from the command).
 */
export const requestApproveSchema = z
  .object({
    id: z.uuid(),
    renterType: z.enum(['institution', 'person']).optional(),
    renterId: z.uuid().optional(),
    createInstitution: z
      .object({
        name: z.string().trim().min(1).max(200),
        type: z.enum(['municipality', 'school', 'club', 'company', 'sponsor', 'other']).default('club'),
      })
      .strict()
      .optional(),
    renterCategory: z.enum(RENTER_CATEGORIES).optional(),
    /** Minor units. */
    amountOverride: z.number().int().min(0).max(100_000_000).nullable().optional(),
    note: optionalText(APPROVAL_NOTE_MAX_LENGTH),
  })
  .strict()

/** `POST /api/facilities/rentals/{id}/reject` (B-25): a reason of 5–500 characters. */
export const requestRejectSchema = z
  .object({ id: z.uuid(), reason: z.string().trim().min(REJECT_REASON_MIN_LENGTH).max(REJECT_REASON_MAX_LENGTH) })
  .strict()

/** `GET /api/facilities/rentals/requests` (B-25, the B-01 widget): the requests awaiting approval, soonest expiry first. */
export const requestQueueQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
})

// --- Entry bans (#122; the incident link and the revocation since E08-S06, #126) ---

export const entryBanCreateSchema = z
  .object({
    placeId: z.uuid(),
    subjectType: z.enum(ENTRY_BAN_SUBJECT_TYPES),
    subjectId: z.uuid(),
    startsOn: calendarDateSchema,
    endsOn: calendarDateSchema.nullable().optional(),
    reason: z.string().trim().min(1).max(2000),
    incidentId: z.uuid().nullable().optional(),
  })
  .strict()

/** `POST /api/facilities/entry-bans/{id}/revoke`: the lock token travels in the optimistic-lock header. */
export const entryBanRevokeSchema = z.object({ id: z.uuid() }).strict()

export const entryBanListQuerySchema = z.object({
  ...listQueryBase,
  sortField: z.enum(['startsOn', 'createdAt', 'updatedAt']).optional(),
  placeId: z.uuid().optional(),
  subjectId: z.uuid().optional(),
  /** `active` = not revoked; `revoked` = revoked. */
  state: z.enum(['active', 'revoked']).optional(),
})

// --- Facility log (#126) ---

const groupPresentSchema = z
  .object({
    occurrenceId: z.uuid().nullable().optional(),
    rentalId: z.uuid().nullable().optional(),
    headcount: z.number().int().min(0).max(HEADCOUNT_MAX),
    adultSupervisorPresent: z.boolean(),
  })
  .strict()

const logFieldsShape = {
  openedAt: instantSchema.nullable().optional(),
  closedAt: instantSchema.nullable().optional(),
  conditionBefore: optionalText(LOG_TEXT_MAX_LENGTH),
  conditionAfter: optionalText(LOG_TEXT_MAX_LENGTH),
  groupsPresent: z.array(groupPresentSchema).max(100).optional(),
  remarks: optionalText(LOG_TEXT_MAX_LENGTH),
}

/**
 * `POST /api/facilities/logs` (`facilities.logs.create`; M-12 "Open facility"): the log of a place and a day, with
 * any of its fields. The command checks the day (422 `log_date_invalid`), the one log per day (409 `log_exists`), the
 * edit window (403 `log_edit_closed`) and the opening and closing rules (422).
 */
export const logCreateSchema = z.object({ placeId: z.uuid(), logDate: calendarDateSchema, ...logFieldsShape }).strict()

/** `PUT /api/facilities/logs` (`facilities.logs.update`; M-12 "Close facility", today's groups): the fields given. */
export const logUpdateSchema = z.object({ id: z.uuid(), ...logFieldsShape }).strict()

export const logListQuerySchema = z.object({
  ...listQueryBase,
  sortField: z.enum(['logDate', 'createdAt', 'updatedAt']).optional(),
  placeId: z.uuid().optional(),
  from: calendarDateSchema.optional(),
  to: calendarDateSchema.optional(),
})

// --- Incidents (#126) ---

/**
 * `POST /api/facilities/incidents` (`facilities.incidents.create`; M-12 "Report incident"): the description's length
 * (10–2000) and the time are checked by the command (422 `incident_description_length`, `incident_time_future`).
 */
export const incidentCreateSchema = z
  .object({
    placeId: z.uuid(),
    occurredAt: instantSchema,
    kind: z.enum(INCIDENT_KINDS),
    description: z.string().max(10_000),
    involved: optionalText(INCIDENT_INVOLVED_MAX_LENGTH),
    actionTaken: z.array(z.enum(INCIDENT_ACTIONS)).max(INCIDENT_ACTIONS.length).optional(),
  })
  .strict()

/** `PUT /api/facilities/incidents` (`facilities.incidents.update`; B-27): the actions taken and the case link only. */
export const incidentUpdateSchema = z
  .object({
    id: z.uuid(),
    actionTaken: z.array(z.enum(INCIDENT_ACTIONS)).max(INCIDENT_ACTIONS.length).optional(),
    threadId: z.uuid().nullable().optional(),
  })
  .strict()

export const incidentListQuerySchema = z.object({
  ...listQueryBase,
  sortField: z.enum(['occurredAt', 'createdAt', 'updatedAt']).optional(),
  placeId: z.uuid().optional(),
  kind: z.enum(INCIDENT_KINDS).optional(),
  /** `open` = the incidents asking for an entry ban that no ban was issued from yet (B-27 "Ban request", DD-R12). */
  banRequest: z.enum(['open']).optional(),
})

/** `GET /api/facilities/today` (M-12): one place, or the first place of the club when none is named. */
export const todayQuerySchema = z.object({ placeId: z.uuid().optional() })

/**
 * `GET /api/facilities/reports/owner` (B-28, REQ-015; #127): a place and a period of club-zone dates, as JSON or CSV.
 * The period rules (from ≤ to, less than a year) answer 422 from the route (`reportPeriodProblem`).
 */
export const ownerReportQuerySchema = z.object({
  placeId: z.uuid(),
  from: calendarDateSchema,
  to: calendarDateSchema,
  format: z.enum(['json', 'csv']).optional(),
})

/**
 * `GET /api/facilities/reports/billing` (season rentals spec REQ-SR07; #1244): a month of the club zone (`YYYY-MM`),
 * optionally only the renters that need an invoice, as JSON or CSV.
 */
export const billingReportQuerySchema = z.object({
  month: z.string().regex(BILLING_MONTH_PATTERN),
  needsInvoice: z.enum(['true', 'false']).optional(),
  format: z.enum(['json', 'csv']).optional(),
})

/**
 * `GET /api/facilities/renters/billing` (REQ-SR06 prefill): a registered renter, both fields or neither — without a
 * renter the route only answers whether the caller may read billing details (200 or 403).
 */
export const renterBillingQuerySchema = z
  .object({
    renterType: z.enum(ENTRY_BAN_SUBJECT_TYPES).optional(),
    renterId: z.uuid().optional(),
  })
  .refine((query) => (query.renterType === undefined) === (query.renterId === undefined))

/**
 * `GET /api/facilities/reports/rented-hours` (REQ-038; #129): a period of club-zone dates, optionally one rented place,
 * as JSON or CSV. The period rules are the owner report's (422 from the route).
 */
export const rentedHoursReportQuerySchema = z.object({
  placeId: z.uuid().optional(),
  from: calendarDateSchema,
  to: calendarDateSchema,
  format: z.enum(['json', 'csv']).optional(),
})

// --- Internal bookings (#123) ---

/**
 * `POST /api/facilities/internal-bookings` (`facilities.internal_bookings.create`, M-11 "Book" → "General purpose"):
 * a place, a period (any length, within the opening hours), the purpose (3–120 characters) and the section the booking
 * is made for. The period, the opening hours and the occupancy are checked by the command (422 / 409 with a code).
 */
export const internalBookingCreateSchema = z
  .object({
    placeId: z.uuid(),
    startsAt: instantSchema,
    endsAt: instantSchema,
    sectionId: z.uuid(),
    purpose: z.string().trim().min(PURPOSE_MIN_LENGTH).max(PURPOSE_MAX_LENGTH),
  })
  .strict()

/** `DELETE /api/facilities/internal-bookings/{id}`: the booker, the section's coordinator or the administrator. */
export const internalBookingCancelSchema = z.object({ id: z.uuid(), reason: optionalText(500) }).strict()

/** `GET /api/facilities/calendar`: a window of at most 31 days; one place (with its timeline) or every bookable place. */
export const calendarQuerySchema = z.object({
  placeId: z.uuid().optional(),
  from: instantSchema,
  to: instantSchema,
})

/** `GET /api/facilities/renters` (facilities parity spec DD-R07, #277): a term of 2–80 characters and a place. */
export const renterSearchQuerySchema = z.object({
  search: z.string().trim().min(RENTER_SEARCH_MIN).max(RENTER_SEARCH_MAX),
  placeId: z.uuid().optional(),
})

// --- Maintenance (REQ-022, DD-36; #128) ---

const costSchema = z.number().int().min(0).max(100_000_000)

/** A task: a window, a due date (recurring: an RRULE) or a usage threshold; the combinations are checked in the command. */
export const maintenanceTaskCreateSchema = z
  .object({
    placeId: z.uuid(),
    kind: z.enum(MAINTENANCE_KINDS),
    responsible: z.enum(MAINTENANCE_RESPONSIBLE).default('club'),
    scheduleType: z.enum(MAINTENANCE_SCHEDULE_TYPES),
    startsAt: instantSchema.nullable().optional(),
    endsAt: instantSchema.nullable().optional(),
    dueDate: calendarDateSchema.nullable().optional(),
    recurrenceRule: z.string().trim().max(200).nullable().optional(),
    usageHoursThreshold: z.number().nullable().optional(),
    /** A usage task counts from this instant (default: now). */
    usageCountedFrom: instantSchema.nullable().optional(),
    cost: costSchema.nullable().optional(),
    notes: optionalText(2000),
  })
  .strict()

/** A change of a planned task; `status: 'cancelled'` cancels it (moving the window flags the conflicts again). */
export const maintenanceTaskUpdateSchema = z
  .object({
    id: z.uuid(),
    placeId: z.uuid().optional(),
    kind: z.enum(MAINTENANCE_KINDS).optional(),
    responsible: z.enum(MAINTENANCE_RESPONSIBLE).optional(),
    startsAt: instantSchema.nullable().optional(),
    endsAt: instantSchema.nullable().optional(),
    dueDate: calendarDateSchema.nullable().optional(),
    recurrenceRule: z.string().trim().max(200).nullable().optional(),
    usageHoursThreshold: z.number().nullable().optional(),
    status: z.literal('cancelled').optional(),
    cost: costSchema.nullable().optional(),
    notes: optionalText(2000),
  })
  .strict()

/** `POST /api/facilities/maintenance-tasks/{id}/complete`. */
export const maintenanceCompleteSchema = z
  .object({
    id: z.uuid(),
    doneAt: instantSchema.optional(),
    cost: costSchema.nullable().optional(),
    notes: optionalText(2000),
  })
  .strict()

export const maintenanceTaskListQuerySchema = z.object({
  ...listQueryBase,
  sortField: z.enum(['startsAt', 'dueDate', 'createdAt', 'updatedAt']).optional(),
  placeId: z.uuid().optional(),
  status: z.enum(MAINTENANCE_STATUSES).optional(),
  scheduleType: z.enum(MAINTENANCE_SCHEDULE_TYPES).optional(),
})

export const placeMaintainerCreateSchema = z.object({ placeId: z.uuid(), personId: z.uuid() }).strict()

export const placeMaintainerDeleteSchema = z.object({ id: z.uuid() }).strict()

export const placeMaintainerListQuerySchema = z.object({
  ...listQueryBase,
  sortField: z.enum(['createdAt']).optional(),
  placeId: z.uuid().optional(),
  personId: z.uuid().optional(),
})

export type RentalCreateInput = z.output<typeof rentalCreateSchema>
export type PublicRequestInput = z.output<typeof publicRequestSchema>
export type RentalQuoteInput = z.output<typeof rentalQuoteSchema>
export type RentalSeriesQuoteInput = z.output<typeof rentalSeriesQuoteSchema>
export type RentalSeriesCreateInput = z.output<typeof rentalSeriesCreateSchema>
export type AvailabilityBulkInput = z.output<typeof availabilityBulkSchema>
