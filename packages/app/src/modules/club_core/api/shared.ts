// Shared pieces of the `club_core` routes: the grant kinds each list allows, their column maps, list-item
// serializers and OpenAPI schemas. Lists filter with `scopeWhere` (foundation spec P-03).
import { z } from 'zod'
import { readOpeningHours, type GrantKind, type ScopeColumnMap } from '@vereino/core'
import { parseContractTerms } from '../lib/contracts'
import { decimalOrNull, parsePlaceContacts } from '../lib/places'

/** Sections are read by the club administrator and by the coordinators of each section (`section_ids`). */
export const SECTION_READ_KINDS: readonly GrantKind[] = ['coordinator', 'club_admin']
export const SECTION_COLUMNS: ScopeColumnMap = { sectionId: 'id' }

/**
 * Places and institutions carry no section, so only the club administrator's grant lists them; a coordinator gets an
 * empty list (place names for later session forms come from an option-source route, phase 2).
 */
export const STRUCTURE_READ_KINDS: readonly GrantKind[] = ['club_admin']
export const STRUCTURE_COLUMNS: ScopeColumnMap = {}

/** The entity ids of the lists (query engine, encryption maps, enrichers). */
export const SECTION_ENTITY_ID = 'club_core:section'
export const PLACE_LIST_ENTITY_ID = 'club_core:place'
export const INSTITUTION_LIST_ENTITY_ID = 'club_core:institution'
export const CONTRACT_LIST_ENTITY_ID = 'club_core:contract'

type Row = Record<string, unknown>

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null)
const bool = (value: unknown): boolean => value === true || value === 't' || value === 'true'

/** A jsonb column as the query engine returns it: an object, or its JSON text. */
function json(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value) as unknown
  } catch {
    return null
  }
}

function iso(value: unknown): string | null {
  let date: Date | null = null
  if (value instanceof Date) date = value
  else if (typeof value === 'string' || typeof value === 'number') date = new Date(value)
  return date && !Number.isNaN(date.getTime()) ? date.toISOString() : null
}

export function sectionListItem(row: Row) {
  return {
    id: String(row.id),
    name: text(row.name),
    description: text(row.description),
    isActive: bool(row.is_active),
    logoAttachmentId: text(row.logo_attachment_id),
    isPublic: bool(row.is_public),
    publicSlug: text(row.public_slug),
    publicDescription: text(row.public_description),
    publicConditions: text(row.public_conditions),
    publicContactName: text(row.public_contact_name),
    publicContactEmail: text(row.public_contact_email),
    publicContactPhone: text(row.public_contact_phone),
    shortDescription: text(row.short_description),
    acceptsApplications: bool(row.accepts_applications),
    discipline: text(row.discipline) ?? 'football',
    vocabulary: text(row.vocabulary),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  }
}

export function placeListItem(row: Row) {
  return {
    id: String(row.id),
    parentPlaceId: text(row.parent_place_id),
    kind: text(row.kind),
    name: text(row.name),
    surface: text(row.surface),
    address: text(row.address),
    geoLat: decimalOrNull(row.geo_lat),
    geoLng: decimalOrNull(row.geo_lng),
    description: text(row.description),
    ownerInstitutionId: text(row.owner_institution_id),
    managedByClub: bool(row.managed_by_club),
    isExternal: bool(row.is_external),
    rentedByClub: bool(row.rented_by_club),
    capacityGroups: typeof row.capacity_groups === 'number' ? row.capacity_groups : Number(row.capacity_groups ?? 1),
    contacts: parsePlaceContacts(row.contacts),
    openingHours: readOpeningHours(json(row.opening_hours)),
    isActive: bool(row.is_active),
    regulationsText: text(row.regulations_text),
    publicSlug: text(row.public_slug),
    isPublicSchedule: bool(row.is_public_schedule),
    acceptsOnlineRequests: bool(row.accepts_online_requests),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  }
}

/** A place list row with the names the list hook adds (UX parity spec, REQ-U03). */
export type PlaceListItem = ReturnType<typeof placeListItem> & {
  ownerName?: string | null
  parentName?: string | null
}

export function institutionListItem(row: Row) {
  return {
    id: String(row.id),
    name: text(row.name),
    type: text(row.type),
    address: text(row.address),
    contactName: text(row.contact_name),
    contactPhone: text(row.contact_phone),
    contactEmail: text(row.contact_email),
    bankAccount: text(row.bank_account),
    notes: text(row.notes),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  }
}

/** A `date` column as `YYYY-MM-DD` (the driver may return a Date or a string). */
function day(value: unknown): string | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10)
  return typeof value === 'string' ? value.slice(0, 10) : null
}

export function contractListItem(row: Row) {
  const terms = text(row.terms)
  return {
    id: String(row.id),
    partyType: text(row.party_type),
    partyId: text(row.party_id),
    kind: text(row.kind),
    validFrom: day(row.valid_from),
    validTo: day(row.valid_to),
    terms: terms ? parseContractTerms(text(row.kind), terms) : null,
    notes: text(row.notes),
    hasAttachment: Boolean(row.attachment_id),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  }
}

/** A contract list row with the party's name the list hook adds; null for an unknown or deleted party. */
export type ContractListItem = ReturnType<typeof contractListItem> & { partyName?: string | null }

export const errorSchema = z.object({ error: z.string(), code: z.string().optional() }).loose()

export const updateResponseSchema = z.object({ ok: z.literal(true), id: z.uuid(), updatedAt: z.string() })

/** The section update answers its words override too (section vocabulary spec REQ-SV11; #1740). */
export const sectionUpdateResponseSchema = updateResponseSchema.extend({ vocabulary: z.string().nullable() })

const coordinatorSchema = z.object({
  assignmentId: z.uuid(),
  personId: z.uuid(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  validFrom: z.string(),
  validTo: z.string().nullable(),
  updatedAt: z.string().nullable(),
})

export const sectionListItemSchema = z.object({
  id: z.uuid(),
  name: z.string().nullable(),
  description: z.string().nullable(),
  isActive: z.boolean(),
  logoAttachmentId: z.string().nullable().describe("The section's own logo; null shows the club logo"),
  isPublic: z.boolean(),
  publicSlug: z.string().nullable(),
  publicDescription: z.string().nullable(),
  publicConditions: z.string().nullable(),
  publicContactName: z.string().nullable(),
  publicContactEmail: z.string().nullable(),
  publicContactPhone: z.string().nullable(),
  shortDescription: z.string().nullable().describe('Shown on the section tile of the public club page (≤ 160)'),
  acceptsApplications: z
    .boolean()
    .describe('Whether the section takes online applications through its sign-up form (sign-up form spec REQ-J01)'),
  discipline: z
    .string()
    .describe(
      'The section discipline (`football`, `swimming`, `other`; any-discipline spec REQ-AD01). Existing sections are football.',
    ),
  vocabulary: z
    .string()
    .nullable()
    .describe(
      'The section’s words for people (`sport`, `instruction`, `classes`; section vocabulary spec REQ-SV11); null = the discipline default.',
    ),
  createdAt: z.string().nullable(),
  updatedAt: z.string().nullable(),
  _people: z
    .object({ coordinators: z.array(coordinatorSchema), coordinatorMissing: z.boolean() })
    .optional()
    .describe('Added by the `people` response enricher: current and future coordinators of the section.'),
  _groups: z
    .object({ activeGroupCount: z.number().int() })
    .optional()
    .describe('Added by the `groups` response enricher: the number of active groups of the section.'),
})

export const placeListItemSchema = z.object({
  id: z.uuid(),
  parentPlaceId: z.string().nullable(),
  kind: z.string().nullable(),
  name: z.string().nullable(),
  surface: z.string().nullable(),
  address: z.string().nullable(),
  geoLat: z.number().nullable(),
  geoLng: z.number().nullable(),
  description: z.string().nullable(),
  ownerInstitutionId: z.string().nullable(),
  managedByClub: z.boolean(),
  isExternal: z.boolean(),
  rentedByClub: z.boolean(),
  capacityGroups: z.number(),
  contacts: z.array(z.object({ role: z.string().nullable(), name: z.string(), phone: z.string().nullable() })),
  openingHours: z
    .object({
      seasons: z.array(
        z.object({
          from: z.string(),
          to: z.string(),
          windows: z.array(z.object({ weekday: z.number(), from: z.string(), to: z.string() })),
        }),
      ),
    })
    .nullable()
    .describe("The place's own opening hours (DD-41); null = inherited from the parent place, or no limit"),
  isActive: z.boolean(),
  /** The place's rules as plain text (UX parity spec, REQ-U03). */
  regulationsText: z.string().nullable(),
  /** The public calendar (DD-23, DD-29; #124). */
  publicSlug: z.string().nullable(),
  isPublicSchedule: z.boolean(),
  acceptsOnlineRequests: z.boolean(),
  createdAt: z.string().nullable(),
  updatedAt: z.string().nullable(),
  /** The owner institution's name; null without an owner (UX parity spec, REQ-U03). */
  ownerName: z.string().nullable().optional(),
  /** The parent place's name; null for a top-level place. */
  parentName: z.string().nullable().optional(),
})

export const institutionListItemSchema = z.object({
  id: z.uuid(),
  name: z.string().nullable(),
  type: z.string().nullable(),
  address: z.string().nullable(),
  contactName: z.string().nullable(),
  contactPhone: z.string().nullable(),
  contactEmail: z.string().nullable(),
  bankAccount: z.string().nullable(),
  notes: z.string().nullable(),
  createdAt: z.string().nullable(),
  updatedAt: z.string().nullable(),
})

export const contractListItemSchema = z.object({
  id: z.uuid(),
  partyType: z.string().nullable(),
  partyId: z.string().nullable(),
  kind: z.string().nullable(),
  validFrom: z.string().nullable(),
  validTo: z.string().nullable(),
  terms: z
    .record(z.string(), z.union([z.number(), z.boolean()]))
    .nullable()
    .describe(
      "A coach contract's rates in grosz (the club model's fields), or a management agreement's rental terms (`paymentDeadlineDays`, `autoExpireUnpaid`); null for the other kinds",
    ),
  notes: z.string().nullable().describe("The club administrator's free-text notes (#1879); null when none"),
  hasAttachment: z
    .boolean()
    .describe('Whether the signed contract PDF is stored (`GET /api/club_core/contracts/{id}/attachment`)'),
  createdAt: z.string().nullable(),
  updatedAt: z.string().nullable(),
  partyName: z.string().nullable().optional().describe("The person's or institution's name; null when unknown"),
})
