// The `club_core` directory, registered in DI as `clubCoreDirectory` (club spec *Architecture*: modules that require
// `club_core` reach its records through DI, never through its entities). `groups` checks that a group's section and
// an external team's institution exist and shows their names next to records it has already authorized (#30);
// `activities` reads places — their names, capacity and the place tree its conflict check projects (#31).
import { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import { escapeLikePattern } from '@open-mercato/shared/lib/db/escapeLikePattern'
import { findOneWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { Institution, Place, Section } from '../data/entities'
import { loadPlaceParents } from '../data/queries'
import { placeRelatives } from '../lib/places'

export type ClubDirectoryScope = { tenantId: string; organizationId: string }

export type SectionDirectoryEntry = {
  id: string
  name: string
  isActive: boolean
  /**
   * The section's public address part (`public_slug`), null while it has none; set by `findSections` only (the group
   * sign-up QR code of `enrolment` builds the section form's address from it, #869).
   */
  publicSlug?: string | null
  /**
   * The section's discipline (`DISCIPLINE_IDS` of `@vereino/core`; any-discipline spec REQ-AD04, #1501): `groups`
   * offers and checks age categories of this discipline, and `activities` offers the event types of its template
   * (REQ-AD07, #1503). Set by `findSections`, `listSections` and `lockSectionForShare`.
   */
  discipline?: string
}

export type InstitutionDirectoryEntry = { id: string; name: string }

/** An institution a renter search finds: its name and type only (facilities parity spec DD-R07, #277). */
export type InstitutionSearchEntry = { id: string; name: string; type: string }

export type PlaceDirectoryEntry = {
  id: string
  name: string
  parentPlaceId: string | null
  /** How many club groups can use the place at the same time (club spec glossary *Place*). */
  capacityGroups: number
  isActive: boolean
  /** The address and map coordinates the member calendar shows (#32; club spec REQ-006, D21). */
  address: string | null
  geoLat: number | null
  geoLng: number | null
  /** A venue outside the club's own places (an away match, a camp); the public events page links its map (#263). */
  isExternal: boolean
}

/** A place as a selector shows it. */
export type PlaceOption = {
  id: string
  name: string
  parentId: string | null
  parentName: string | null
  /** The place kind (`pitch`, `hall`, …) and its surface, as the facilities cards show them (#275). */
  kind: string
  surface: string | null
  capacityGroups: number
  isLeaf: boolean
  /** A venue outside the club's own places; never bookable (facilities parity spec, #275). */
  isExternal: boolean
  acceptsOnlineRequests: boolean
}

/** Who a rental of a place is paid to (facilities spec DD-19, J-007 step 4): the owner institution and its account. */
export type PlacePayee = { institutionId: string; name: string; bankAccount: string | null }

/** A place with its ancestors and descendants in the live tree of the club. */
export type PlaceFamily = { place: PlaceDirectoryEntry; ancestorIds: string[]; descendantIds: string[] }

/** A live place the club rents from its owner (`rented_by_club`, REQ-038) with its live descendants. */
export type RentedPlace = { id: string; name: string; isActive: boolean; descendantIds: string[] }

export type ClubCoreDirectory = {
  /** The live sections of the organization among `ids`, by id, with their `publicSlug`; `em` is the caller's when given. */
  findSections(
    scope: ClubDirectoryScope,
    ids: readonly string[],
    em?: EntityManager,
  ): Promise<Map<string, SectionDirectoryEntry>>
  /**
   * A live section of the organization read `FOR SHARE` in the caller's transaction (`em` is required), or null. A
   * group write that needs an active section takes this lock, so it serializes with a section deactivation or delete,
   * which holds the row `FOR UPDATE` while it checks the section's groups (UX parity spec DD-U08).
   */
  lockSectionForShare(
    scope: ClubDirectoryScope,
    sectionId: string,
    em: EntityManager,
  ): Promise<SectionDirectoryEntry | null>
  /**
   * The live active sections of the organization, by name: all of them (`sectionIds` null) or those among
   * `sectionIds` — the section targets an author may address (foundation III `AudiencePicker`, #35).
   */
  listSections(
    scope: ClubDirectoryScope,
    sectionIds: readonly string[] | null,
    em?: EntityManager,
  ): Promise<SectionDirectoryEntry[]>
  /** The live institutions of the organization among `ids`, by id (names only; contacts stay encrypted here). */
  findInstitutions(
    scope: ClubDirectoryScope,
    ids: readonly string[],
    em?: EntityManager,
  ): Promise<Map<string, InstitutionDirectoryEntry>>
  /**
   * The live institutions of the organization whose name contains `query` (case-insensitive), by name, at most
   * `limit` (1–50): the renter search of the facilities slot dialog (facilities parity spec DD-R07, #277). Name and
   * type only; the contacts stay encrypted here.
   */
  searchInstitutions(
    scope: ClubDirectoryScope,
    query: string,
    limit: number,
    em?: EntityManager,
  ): Promise<InstitutionSearchEntry[]>
  /**
   * The live institutions of the organization by name, at most `INSTITUTION_OPTIONS_MAX`, optionally those whose name
   * contains `search`: the names-only option source of `GET /api/club_core/institutions/options` (people life-cycle
   * spec REQ-L14, picker row 6). `type` keeps the institutions of one type only (the partner clubs of an open event,
   * institutions of type `club`; open tournaments spec DD-OE10, #1111).
   */
  institutionOptions(
    scope: ClubDirectoryScope,
    search?: string,
    em?: EntityManager,
    type?: string,
  ): Promise<InstitutionDirectoryEntry[]>
  /** The live places of the organization among `ids`, by id (names, parent, capacity; contacts stay encrypted). */
  findPlaces(
    scope: ClubDirectoryScope,
    ids: readonly string[],
    em?: EntityManager,
  ): Promise<Map<string, PlaceDirectoryEntry>>
  /**
   * The places among `ids` that are published (#1891): live, active, with a public calendar (`is_public_schedule`) and a
   * public slug — the places `/p/{club}/places/{slug}` shows. The caller still checks that the club publishes its
   * `places_calendar` block. Ids only.
   */
  publishedPlaceIds(scope: ClubDirectoryScope, ids: readonly string[], em?: EntityManager): Promise<Set<string>>
  /** A live place with its ancestors and descendants, or null for an unknown place. */
  placeFamily(scope: ClubDirectoryScope, placeId: string, em?: EntityManager): Promise<PlaceFamily | null>
  /** The live active places of the club for a selector, by name; a leaf takes sessions and bookings. */
  placeOptions(scope: ClubDirectoryScope, em?: EntityManager): Promise<PlaceOption[]>
  /**
   * The owner institution of the place or of its nearest ancestor with one, with its decrypted bank account (the
   * transfer details of an approved rental, #125); null when no place on the chain names a live owner.
   */
  placePayee(scope: ClubDirectoryScope, placeId: string, em?: EntityManager): Promise<PlacePayee | null>
  /**
   * The live places flagged `rented_by_club`, active or not, by name, each with its live descendants (the rented-hours
   * report, facilities REQ-038, #129).
   */
  rentedPlaces(scope: ClubDirectoryScope, em?: EntityManager): Promise<RentedPlace[]>
}

export async function findSections(
  em: EntityManager,
  scope: ClubDirectoryScope,
  ids: readonly string[],
): Promise<Map<string, SectionDirectoryEntry>> {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return new Map()
  const rows = await em.find(
    Section,
    { id: { $in: unique }, ...scope, deletedAt: null },
    { fields: ['id', 'name', 'isActive', 'publicSlug', 'discipline'] },
  )
  return new Map(
    rows.map((row) => [
      row.id,
      {
        id: row.id,
        name: row.name,
        isActive: row.isActive,
        publicSlug: row.publicSlug ?? null,
        discipline: row.discipline,
      },
    ]),
  )
}

export async function lockSectionForShare(
  em: EntityManager,
  scope: ClubDirectoryScope,
  sectionId: string,
): Promise<SectionDirectoryEntry | null> {
  const row = await em.findOne(
    Section,
    { id: sectionId, ...scope, deletedAt: null },
    { fields: ['id', 'name', 'isActive', 'discipline'], lockMode: LockMode.PESSIMISTIC_READ },
  )
  return row ? { id: row.id, name: row.name, isActive: row.isActive, discipline: row.discipline } : null
}

export async function listSections(
  em: EntityManager,
  scope: ClubDirectoryScope,
  sectionIds: readonly string[] | null,
): Promise<SectionDirectoryEntry[]> {
  if (sectionIds && sectionIds.length === 0) return []
  const rows = await em.find(
    Section,
    { ...scope, deletedAt: null, isActive: true, ...(sectionIds ? { id: { $in: [...sectionIds] } } : {}) },
    { fields: ['id', 'name', 'isActive', 'discipline'], orderBy: { name: 'asc' }, limit: 500 },
  )
  return rows.map((row) => ({ id: row.id, name: row.name, isActive: row.isActive, discipline: row.discipline }))
}

export async function findInstitutions(
  em: EntityManager,
  scope: ClubDirectoryScope,
  ids: readonly string[],
): Promise<Map<string, InstitutionDirectoryEntry>> {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return new Map()
  const rows = await em.find(
    Institution,
    { id: { $in: unique }, ...scope, deletedAt: null },
    { fields: ['id', 'name'] },
  )
  return new Map(rows.map((row) => [row.id, { id: row.id, name: row.name }]))
}

/** The most institutions one search returns. */
export const INSTITUTION_SEARCH_MAX = 50

export async function searchInstitutions(
  em: EntityManager,
  scope: ClubDirectoryScope,
  query: string,
  limit: number,
): Promise<InstitutionSearchEntry[]> {
  const term = query.trim()
  const size = Math.min(Math.max(Math.trunc(limit), 0), INSTITUTION_SEARCH_MAX)
  if (!term || size === 0) return []
  const rows = await em.find(
    Institution,
    { ...scope, deletedAt: null, name: { $ilike: `%${escapeLikePattern(term)}%` } },
    { fields: ['id', 'name', 'type'], orderBy: { name: 'asc', id: 'asc' }, limit: size },
  )
  return rows.map((row) => ({ id: row.id, name: row.name, type: row.type }))
}

export const INSTITUTION_OPTIONS_MAX = 200

export async function institutionOptions(
  em: EntityManager,
  scope: ClubDirectoryScope,
  search?: string,
  type?: string,
): Promise<InstitutionDirectoryEntry[]> {
  const term = search?.trim()
  const rows = await em.find(
    Institution,
    {
      ...scope,
      deletedAt: null,
      ...(term ? { name: { $ilike: `%${escapeLikePattern(term)}%` } } : {}),
      ...(type ? { type } : {}),
    },
    { fields: ['id', 'name'], orderBy: { name: 'asc', id: 'asc' }, limit: INSTITUTION_OPTIONS_MAX },
  )
  return rows.map((row) => ({ id: row.id, name: row.name }))
}

/** A stored decimal coordinate (the driver returns a string) as a number, or null. */
function coordinate(value: string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

/**
 * The owner institutions' and parent places' names of one page of the places list (UX parity spec, REQ-U03), read in
 * the caller's scope; a deleted owner or parent is absent from its map.
 */
export async function placeListNames(
  em: EntityManager,
  scope: ClubDirectoryScope,
  ownerIds: readonly string[],
  parentIds: readonly string[],
): Promise<{ owners: Map<string, string>; parents: Map<string, string> }> {
  const uniqueParents = [...new Set(parentIds)]
  const [owners, parents] = await Promise.all([
    findInstitutions(em, scope, ownerIds),
    uniqueParents.length > 0
      ? em.find(Place, { id: { $in: uniqueParents }, ...scope, deletedAt: null }, { fields: ['id', 'name'] })
      : Promise.resolve([]),
  ])
  return {
    owners: new Map([...owners.values()].map((owner) => [owner.id, owner.name])),
    parents: new Map(parents.map((parent) => [parent.id, parent.name])),
  }
}

export async function findPlaces(
  em: EntityManager,
  scope: ClubDirectoryScope,
  ids: readonly string[],
): Promise<Map<string, PlaceDirectoryEntry>> {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return new Map()
  const rows = await em.find(
    Place,
    { id: { $in: unique }, ...scope, deletedAt: null },
    {
      fields: [
        'id',
        'name',
        'parentPlaceId',
        'capacityGroups',
        'isActive',
        'address',
        'geoLat',
        'geoLng',
        'isExternal',
      ],
    },
  )
  return new Map(
    rows.map((row) => [
      row.id,
      {
        id: row.id,
        name: row.name,
        parentPlaceId: row.parentPlaceId ?? null,
        capacityGroups: row.capacityGroups,
        isActive: row.isActive,
        address: row.address ?? null,
        geoLat: coordinate(row.geoLat),
        geoLng: coordinate(row.geoLng),
        isExternal: row.isExternal,
      },
    ]),
  )
}

export async function publishedPlaceIds(
  em: EntityManager,
  scope: ClubDirectoryScope,
  ids: readonly string[],
): Promise<Set<string>> {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return new Set()
  const rows = await em.find(
    Place,
    {
      id: { $in: unique },
      ...scope,
      isActive: true,
      isPublicSchedule: true,
      publicSlug: { $ne: null },
      deletedAt: null,
    },
    { fields: ['id'] },
  )
  return new Set(rows.map((row) => row.id))
}

export async function placeFamily(
  em: EntityManager,
  scope: ClubDirectoryScope,
  placeId: string,
): Promise<PlaceFamily | null> {
  const place = (await findPlaces(em, scope, [placeId])).get(placeId)
  if (!place) return null
  return { place, ...placeRelatives(placeId, await loadPlaceParents(em, scope)) }
}

export async function placeOptions(em: EntityManager, scope: ClubDirectoryScope): Promise<PlaceOption[]> {
  const rows = await em.find(
    Place,
    { ...scope, deletedAt: null },
    {
      fields: [
        'id',
        'name',
        'parentPlaceId',
        'kind',
        'surface',
        'capacityGroups',
        'isActive',
        'isExternal',
        'acceptsOnlineRequests',
      ],
      orderBy: { name: 'asc' },
    },
  )
  const names = new Map(rows.map((row) => [row.id, row.name]))
  const parents = new Set(rows.flatMap((row) => (row.parentPlaceId ? [row.parentPlaceId] : [])))
  return rows
    .filter((row) => row.isActive)
    .map((row) => ({
      id: row.id,
      name: row.name,
      parentId: row.parentPlaceId ?? null,
      parentName: row.parentPlaceId ? (names.get(row.parentPlaceId) ?? null) : null,
      kind: row.kind,
      surface: row.surface ?? null,
      capacityGroups: row.capacityGroups,
      isLeaf: !parents.has(row.id),
      isExternal: row.isExternal,
      acceptsOnlineRequests: row.acceptsOnlineRequests,
    }))
}

export async function placePayee(
  em: EntityManager,
  scope: ClubDirectoryScope,
  placeId: string,
): Promise<PlacePayee | null> {
  const parents = await loadPlaceParents(em, scope)
  const chain = [placeId, ...placeRelatives(placeId, parents).ancestorIds]
  const places = await em.find(
    Place,
    { id: { $in: chain }, ...scope, deletedAt: null },
    { fields: ['id', 'ownerInstitutionId'] },
  )
  const owners = new Map(places.map((place) => [place.id, place.ownerInstitutionId ?? null]))
  for (const id of chain) {
    const ownerId = owners.get(id)
    if (!ownerId) continue
    const owner = await findOneWithDecryption(em, Institution, { id: ownerId, ...scope, deletedAt: null }, {}, scope)
    if (owner) return { institutionId: owner.id, name: owner.name, bankAccount: owner.bankAccount ?? null }
  }
  return null
}

export async function rentedPlaces(em: EntityManager, scope: ClubDirectoryScope): Promise<RentedPlace[]> {
  const rows = await em.find(
    Place,
    { ...scope, deletedAt: null, rentedByClub: true },
    { fields: ['id', 'name', 'isActive'], orderBy: { name: 'asc', id: 'asc' } },
  )
  if (rows.length === 0) return []
  const parents = await loadPlaceParents(em, scope)
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    isActive: row.isActive,
    descendantIds: placeRelatives(row.id, parents).descendantIds,
  }))
}

export function createClubCoreDirectory(getEm: () => EntityManager): ClubCoreDirectory {
  return {
    findSections: (scope, ids, em) => findSections(em ?? getEm().fork(), scope, ids),
    lockSectionForShare: (scope, sectionId, em) => lockSectionForShare(em, scope, sectionId),
    listSections: (scope, sectionIds, em) => listSections(em ?? getEm().fork(), scope, sectionIds),
    findInstitutions: (scope, ids, em) => findInstitutions(em ?? getEm().fork(), scope, ids),
    searchInstitutions: (scope, query, limit, em) => searchInstitutions(em ?? getEm().fork(), scope, query, limit),
    institutionOptions: (scope, search, em, type) => institutionOptions(em ?? getEm().fork(), scope, search, type),
    findPlaces: (scope, ids, em) => findPlaces(em ?? getEm().fork(), scope, ids),
    publishedPlaceIds: (scope, ids, em) => publishedPlaceIds(em ?? getEm().fork(), scope, ids),
    placeFamily: (scope, placeId, em) => placeFamily(em ?? getEm().fork(), scope, placeId),
    placeOptions: (scope, em) => placeOptions(em ?? getEm().fork(), scope),
    placePayee: (scope, placeId, em) => placePayee(em ?? getEm().fork(), scope, placeId),
    rentedPlaces: (scope, em) => rentedPlaces(em ?? getEm().fork(), scope),
  }
}
