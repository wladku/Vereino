// The reads of `open_events` (open tournaments spec M-OE1, M-OE2, P-OE1, BR-OE5, REQ-OE02; #1111): the organiser's list
// of club events, one event's sign-up settings for the set-up form, and the public sign-up block. Every member read
// runs in the trusted scope and applies BR-OE5; an event the caller does not organise answers like an unknown one.
import type { EntityManager } from '@mikro-orm/postgresql'
import { findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import type { AwilixContainer } from 'awilix'
import { clubAddressBase, clubPathAddress, type ActingRole, type Scope } from '@vereino/core'
import type { ClubEventFact } from '../../activities/services/club-event-facts'
import { OpenEvent, OpenEventCategory, OpenEventEntry } from '../data/entities'
import { categoryFull, signupState, type SignupState } from '../lib/board'
import { signupAllowedOnInstance } from '../lib/entries'
import { orderEvents, pageOf, type Page } from '../lib/list'
import { signupPath } from '../lib/paths'
import { namesOrganisers, organiserRole } from '../lib/organisers'
import type { CategoryKind, PartnerClub } from '../lib/setup'
import { hasPublishedStandings, publicResults, type PublicCategoryResults } from './public-results'
import {
  clubEventFact,
  clubEventFacts,
  clubSettings,
  clubToday,
  organiserOptions,
  partnerClubOptions,
  publicSite,
  type OpenEventsScope,
  type OrganiserOption,
  type PartnerClubOption,
} from './directory'

export type ReadContext = { container: AwilixContainer; scope: OpenEventsScope; grants: Scope }

const emOf = (container: AwilixContainer): EntityManager => container.resolve<EntityManager>('em').fork()

/** The live open event rows of the club events among `clubEventIds`, by club event id. */
export async function openEventsOf(
  em: EntityManager,
  scope: OpenEventsScope,
  clubEventIds: readonly string[],
): Promise<Map<string, OpenEvent>> {
  if (clubEventIds.length === 0) return new Map()
  const rows = await em.find(OpenEvent, { ...scope, clubEventId: { $in: [...clubEventIds] }, deletedAt: null })
  return new Map(rows.map((row) => [row.clubEventId, row]))
}

/** The live categories of an open event, in their order. */
export function categoriesOf(em: EntityManager, scope: OpenEventsScope, openEventId: string) {
  return em.find(
    OpenEventCategory,
    { ...scope, openEventId, deletedAt: null },
    { orderBy: { sortOrder: 'asc', createdAt: 'asc', id: 'asc' } },
  )
}

/** BR-OE4: the accepted entries of each category among `categoryIds`. */
export async function acceptedCounts(
  em: EntityManager,
  scope: OpenEventsScope,
  categoryIds: readonly string[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>()
  if (categoryIds.length === 0) return counts
  const rows = await em.find(
    OpenEventEntry,
    { ...scope, categoryId: { $in: [...categoryIds] }, state: 'accepted', deletedAt: null },
    { fields: ['id', 'categoryId'] },
  )
  for (const row of rows) counts.set(row.categoryId, (counts.get(row.categoryId) ?? 0) + 1)
  return counts
}

// --- M-OE1: the organiser's list ---

export type EventListItem = {
  clubEventId: string
  name: string
  sectionId: string | null
  isPublic: boolean
  status: string
  startsAt: string | null
  endsAt: string | null
  openEvent: { id: string; signupEnabled: boolean; signupClosesAt: string | null; categories: number } | null
}

export async function listEvents(
  ctx: ReadContext,
  paging: { page: number; pageSize: number },
  now: Date = new Date(),
): Promise<Page<EventListItem>> {
  const em = emOf(ctx.container)
  const facts = await clubEventFacts(ctx.container, ctx.scope, {}, em)
  const rows = await openEventsOf(
    em,
    ctx.scope,
    facts.map((fact) => fact.id),
  )
  const organised = facts.filter(
    (fact) => organiserRole(ctx.grants, fact, rows.get(fact.id)?.organizerPersonIds ?? []) !== null,
  )
  const openIds = organised.flatMap((fact) => {
    const row = rows.get(fact.id)
    return row ? [row.id] : []
  })
  const categories =
    openIds.length > 0
      ? await em.find(
          OpenEventCategory,
          { ...ctx.scope, openEventId: { $in: openIds }, deletedAt: null },
          { fields: ['id', 'openEventId'] },
        )
      : []
  const counts = new Map<string, number>()
  for (const row of categories) counts.set(row.openEventId, (counts.get(row.openEventId) ?? 0) + 1)
  const items = orderEvents(organised, now).map((fact): EventListItem => {
    const row = rows.get(fact.id)
    return {
      clubEventId: fact.id,
      name: fact.name,
      sectionId: fact.sectionId,
      isPublic: fact.isPublic,
      status: fact.status,
      startsAt: fact.startsAt,
      endsAt: fact.endsAt,
      openEvent: row
        ? {
            id: row.id,
            signupEnabled: row.signupEnabled,
            signupClosesAt: row.signupClosesAt?.toISOString() ?? null,
            categories: counts.get(row.id) ?? 0,
          }
        : null,
    }
  })
  return pageOf(items, paging.page, paging.pageSize)
}

// --- M-OE2: the set-up form ---

export type CategoryView = {
  id: string
  name: string
  kind: CategoryKind
  birthYearFrom: number
  birthYearTo: number
  places: number | null
  feeStandard: number
  feeMember: number | null
  feePartner: number | null
  currency: string
}

export function categoryView(row: OpenEventCategory): CategoryView {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    birthYearFrom: row.birthYearFrom,
    birthYearTo: row.birthYearTo,
    places: row.places ?? null,
    feeStandard: row.feeStandard,
    feeMember: row.feeMember ?? null,
    feePartner: row.feePartner ?? null,
    currency: row.currency,
  }
}

export type OpenEventDetail = {
  clubEvent: Pick<
    ClubEventFact,
    'id' | 'name' | 'publicSlug' | 'sectionId' | 'isPublic' | 'status' | 'startsAt' | 'endsAt'
  >
  openEvent: {
    id: string
    signupEnabled: boolean
    signupClosesAt: string | null
    contactName: string | null
    contactEmail: string | null
    contactPhone: string | null
    rulesUrl: string | null
    informationText: string | null
    organizerPersonIds: string[]
    partnerClubs: PartnerClub[]
    updatedAt: string
  } | null
  categories: CategoryView[]
  defaults: { currency: string; timeZone: string; contactPhone: string | null }
  /**
   * The full address of the sign-up form (#1403), null while the club has no page address; it works only while the club
   * page is on (`clubPageEnabled`), the event is public and sign-up is open.
   */
  signupUrl: string | null
  clubPageEnabled: boolean
  actingRole: ActingRole
  canNameOrganisers: boolean
  organiserOptions: OrganiserOption[]
  partnerClubOptions: PartnerClubOption[]
}

/** The set-up of one club event the caller organises, or null (unknown, another club's, or not organised). */
export async function eventDetail(ctx: ReadContext, clubEventId: string): Promise<OpenEventDetail | null> {
  const em = emOf(ctx.container)
  const fact = await clubEventFact(ctx.container, ctx.scope, clubEventId, em)
  if (!fact) return null
  const row = (
    await findWithDecryption(em, OpenEvent, { ...ctx.scope, clubEventId, deletedAt: null }, {}, ctx.scope)
  ).at(0)
  const actingRole = organiserRole(ctx.grants, fact, row?.organizerPersonIds ?? [])
  if (!actingRole) return null
  const settings = await clubSettings(ctx.container, ctx.scope)
  const [categories, organisers, partners] = await Promise.all([
    row ? categoriesOf(em, ctx.scope, row.id) : Promise.resolve([]),
    organiserOptions(ctx.container, ctx.scope, clubToday(settings), em),
    partnerClubOptions(ctx.container, ctx.scope, em),
  ])
  return {
    clubEvent: {
      id: fact.id,
      name: fact.name,
      publicSlug: fact.publicSlug,
      sectionId: fact.sectionId,
      isPublic: fact.isPublic,
      status: fact.status,
      startsAt: fact.startsAt,
      endsAt: fact.endsAt,
    },
    openEvent: row
      ? {
          id: row.id,
          signupEnabled: row.signupEnabled,
          signupClosesAt: row.signupClosesAt?.toISOString() ?? null,
          contactName: row.contactName ?? null,
          contactEmail: row.contactEmail ?? null,
          contactPhone: row.contactPhone ?? null,
          rulesUrl: row.rulesUrl ?? null,
          informationText: row.informationText ?? null,
          organizerPersonIds: [...row.organizerPersonIds],
          partnerClubs: [...row.partnerClubs],
          updatedAt: row.updatedAt.toISOString(),
        }
      : null,
    categories: categories.map(categoryView),
    defaults: { currency: settings.currency, timeZone: settings.timeZone, contactPhone: settings.contactPhone },
    signupUrl: settings.publicSlug
      ? clubPathAddress(clubAddressBase(process.env), signupPath(settings.publicSlug, fact.publicSlug))
      : null,
    clubPageEnabled: settings.pageEnabled,
    actingRole,
    canNameOrganisers: namesOrganisers(ctx.grants, fact),
    organiserOptions: organisers,
    partnerClubOptions: partners,
  }
}

// --- P-OE1: the public sign-up block ---

export type PublicBoardCategory = Omit<CategoryView, 'id'> & { id: string; full: boolean } & PublicCategoryResults

export type PublicBoard = {
  signupState: SignupState
  signupClosesAt: string | null
  timeZone: string
  categories: PublicBoardCategory[]
}

/**
 * The block of a published club event with sign-up switched on, or null (an unknown club, a club that publishes no
 * events, an unknown or non-public event, no sign-up settings or sign-up switched off — the block hides). Sessionless:
 * the club comes from the one slug lookup of `clubCorePublicSite` (D-024/D-026); every further read runs in its scope.
 * A category is full when its accepted entries reach its places (BR-OE4, phase 2). Phase 4 (#1114, BR-OE9, BR-OE10): a
 * team category lists its accepted teams by team and club name and its published standings, an individual category
 * the count of its accepted entries — never a person's name. Published standings keep the block after sign-up is off.
 */
export async function publicBoard(
  container: AwilixContainer,
  clubSlug: string,
  eventSlug: string,
  now: Date = new Date(),
): Promise<PublicBoard | null> {
  const club = await publicSite(container).clubFrame(clubSlug)
  if (club.status !== 'ok' || !club.value.publishedBlocks.includes('events')) return null
  const scope: OpenEventsScope = { tenantId: club.value.tenantId, organizationId: club.value.organizationId }
  const em = emOf(container)
  const fact = (await clubEventFacts(container, scope, { slug: eventSlug }, em)).at(0)
  if (!fact?.isPublic) return null
  const row = (await openEventsOf(em, scope, [fact.id])).get(fact.id)
  if (!row) return null
  if (!row.signupEnabled && !(await hasPublishedStandings(em, scope, row.id))) return null
  const [categories, settings] = await Promise.all([categoriesOf(em, scope, row.id), clubSettings(container, scope)])
  const [taken, results] = await Promise.all([
    acceptedCounts(
      em,
      scope,
      categories.map((category) => category.id),
    ),
    publicResults(em, scope, categories),
  ])
  const state = signupState(
    {
      signupEnabled: row.signupEnabled,
      signupClosesAt: row.signupClosesAt ?? null,
      cancelledAt: row.cancelledAt ?? null,
    },
    fact,
    now,
  )
  return {
    // *Rollout*, Q-OE11: a production instance without `OPEN_EVENTS_SIGNUP_PRODUCTION` shows sign-up closed.
    signupState: state === 'open' && !signupAllowedOnInstance(process.env) ? 'closed' : state,
    signupClosesAt: row.signupClosesAt?.toISOString() ?? null,
    timeZone: settings.timeZone,
    categories: categories.map((category) => ({
      ...categoryView(category),
      full: categoryFull(category.places ?? null, taken.get(category.id) ?? 0),
      ...(results.get(category.id) ?? { teams: null, accepted: null, standings: null }),
    })),
  }
}
