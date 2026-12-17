// The reads of the entries of `open_events` (open tournaments spec P-OE2, P-OE4, M-OE1 tile, M-OE3, B-OE1, BR-OE5;
// #1112): the public form of an open event, the entrant's status page, the organiser's list and detail of entries and
// the Today summary. Every member read runs in the trusted scope and applies BR-OE5: an entry of an event the caller
// does not organise answers like an unknown one. The public reads name the club from the one slug lookup and narrow
// every further read to it; they return no person's data but the entrant's own (status, behind the token).
import type { EntityManager } from '@mikro-orm/postgresql'
import { findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import type { AwilixContainer } from 'awilix'
import { DEFAULT_VOCABULARY, type ActingRole, type VocabularyId } from '@vereino/core'
import { messageVocabulary } from '@/modules/foundation'
import type { ClubEventFact } from '../../activities/services/club-event-facts'
import { OpenEvent, OpenEventCategory, OpenEventEntry } from '../data/entities'
import type { EntryListQuery } from '../data/validators'
import { categoryFull } from '../lib/board'
import { eventStarted } from '../lib/entries'
import { acceptedFee, feeCancellable, feeRecordable, paidAfterClose, type FeeState, type FeeTier } from '../lib/fees'
import { pageFrom, pageOf, pageOffset, type Page } from '../lib/list'
import { organiserRole } from '../lib/organisers'
import { isWithdrawableState, tabOf, tabStates, type EntryKind, type EntryState, type EntryTab } from '../lib/states'
import { clubEventFacts, publicSite, type OpenEventsScope } from './directory'
import { publicTarget, waitingNumbersOf } from './entries'
import { entryLinks } from './links'
import { acceptedCounts, categoryView, type CategoryView, type ReadContext } from './views'

const emOf = (container: AwilixContainer): EntityManager => container.resolve<EntityManager>('em').fork()

// --- P-OE2: the public form ---

export type PublicFormCategory = CategoryView & { full: boolean }

export type PublicForm = {
  club: { name: string; slug: string }
  event: { name: string; slug: string; startsAt: string | null; endsAt: string | null }
  signupClosesAt: string | null
  timeZone: string
  rulesUrl: string | null
  informationText: string | null
  partnerClubs: { id: string; name: string }[]
  categories: PublicFormCategory[]
  /**
   * The words for people of the event's section, or the club's for a whole-club event (section vocabulary spec REQ-SV08,
   * Q-SV07; #1683).
   */
  vocabulary: VocabularyId
}

/** The form of an open event while sign-up is open; null otherwise (404 `signup_closed`). */
export async function publicForm(
  container: AwilixContainer,
  clubSlug: string,
  eventSlug: string,
  now: Date = new Date(),
): Promise<PublicForm | null> {
  const em = emOf(container)
  const target = await publicTarget(container, clubSlug, eventSlug, em, now)
  if (!target || target.state !== 'open') return null
  const taken = await acceptedCounts(
    em,
    target.scope,
    target.categories.map((category) => category.id),
  )
  return {
    club: { name: target.clubName, slug: clubSlug },
    event: {
      name: target.fact.name,
      slug: target.fact.publicSlug,
      startsAt: target.fact.startsAt,
      endsAt: target.fact.endsAt,
    },
    signupClosesAt: target.openEvent.signupClosesAt?.toISOString() ?? null,
    timeZone: target.timeZone,
    rulesUrl: target.openEvent.rulesUrl ?? null,
    informationText: target.openEvent.informationText ?? null,
    partnerClubs: target.openEvent.partnerClubs.map((club) => ({ id: club.id, name: club.name })),
    categories: target.categories.map((category) => ({
      ...categoryView(category),
      full: categoryFull(category.places ?? null, taken.get(category.id) ?? 0),
    })),
    vocabulary:
      (await messageVocabulary(container, target.scope, { sectionId: target.fact.sectionId })) ?? DEFAULT_VOCABULARY,
  }
}

// --- P-OE4: the status page ---

export type EntryStatus = {
  club: { name: string; slug: string }
  eventName: string
  eventSlug: string | null
  categoryName: string
  kind: EntryKind
  state: EntryState
  teamName: string | null
  waitingNumber: number | null
  decisionReason: string | null
  confirmedAt: string | null
  decidedAt: string | null
  closedAt: string | null
  canWithdraw: boolean
  /** The fee fixed at acceptance and whether it was paid (P-OE4, #1113); null without a fee. */
  fee: { amount: number; currency: string; tier: FeeTier | null; state: FeeState } | null
}

/** The fee an entrant or an organiser sees: the amount fixed at acceptance; null when there is none. */
function feeView(
  row: Pick<OpenEventEntry, 'feeAmount' | 'feeTier' | 'feeState'>,
  currency: string,
): { amount: number; currency: string; tier: FeeTier | null; state: FeeState } | null {
  if (!row.feeAmount) return null
  return { amount: row.feeAmount, currency, tier: row.feeTier ?? null, state: row.feeState }
}

export type StatusResult =
  | { status: 'ok'; value: EntryStatus }
  | { status: 'unknown' }
  | { status: 'expired' | 'used'; club: { name: string; slug: string } }

/** The entry behind a status token, looked up within the slug's club only; spends nothing. */
export async function entryStatus(
  container: AwilixContainer,
  clubSlug: string,
  token: string,
  now: Date = new Date(),
): Promise<StatusResult> {
  const club = await publicSite(container).clubFrame(clubSlug)
  if (club.status !== 'ok') return { status: 'unknown' }
  const scope: OpenEventsScope = { tenantId: club.value.tenantId, organizationId: club.value.organizationId }
  const clubInfo = { name: club.value.club.name, slug: clubSlug }
  const em = emOf(container)
  const inspected = await entryLinks(container).inspect(em, token, { scope })
  if (!inspected) return { status: 'unknown' }
  if (inspected.state !== 'active') return { status: inspected.state, club: clubInfo }
  const row = await em.findOne(OpenEventEntry, { id: inspected.view.link.entryId, ...scope, deletedAt: null })
  if (!row || row.state === 'unconfirmed') return { status: 'unknown' }
  const decrypted = (
    await findWithDecryption(em, OpenEventEntry, { id: row.id, ...scope }, { fields: ['id', 'decisionReason'] }, scope)
  ).at(0)
  const [openEvent, category] = await Promise.all([
    em.findOne(OpenEvent, { id: row.openEventId, ...scope }),
    em.findOne(OpenEventCategory, { id: row.categoryId, ...scope }),
  ])
  const fact = openEvent ? (await clubEventFacts(container, scope, { ids: [openEvent.clubEventId] }, em)).at(0) : null
  const numbers =
    row.state === 'waiting' ? await waitingNumbersOf(em, scope, [row.categoryId]) : new Map<string, number>()
  return {
    status: 'ok',
    value: {
      club: clubInfo,
      eventName: fact?.name ?? '—',
      eventSlug: fact?.isPublic ? fact.publicSlug : null,
      categoryName: category?.name ?? '—',
      kind: row.kind,
      state: row.state,
      teamName: row.teamName ?? null,
      waitingNumber: numbers.get(row.id) ?? null,
      decisionReason: row.state === 'rejected' ? (decrypted?.decisionReason ?? null) : null,
      confirmedAt: row.confirmedAt?.toISOString() ?? null,
      decidedAt: row.decidedAt?.toISOString() ?? null,
      closedAt: row.closedAt?.toISOString() ?? null,
      canWithdraw: isWithdrawableState(row.state) && !eventStarted(openEvent?.eventStartsAt ?? null, now),
      fee: category ? feeView(row, category.currency) : null,
    },
  }
}

// --- M-OE3, B-OE1: the organiser's list ---

export type EntryListItem = {
  id: string
  clubEventId: string
  eventName: string
  categoryId: string
  categoryName: string
  kind: EntryKind
  state: EntryState
  tab: EntryTab | null
  source: 'form' | 'organiser'
  /** A team's name and club, or the child's name and birth year (the organiser's view only). */
  title: string
  subtitle: string | null
  feeTierClaim: FeeTier
  feeTier: FeeTier | null
  /** Minor units fixed at acceptance (BR-OE7), null before; with the category's currency. */
  feeAmount: number | null
  currency: string
  feeState: FeeState
  /** DD-OE09: a closed entry whose fee was paid (the "Paid fees of cancelled entries" list). */
  paidAfterClose: boolean
  confirmedAt: string | null
  closedAt: string | null
  waitingNumber: number | null
  updatedAt: string
}

export type EntryCategorySummary = {
  id: string
  name: string
  kind: EntryKind
  places: number | null
  taken: number
  waiting: number
  new: number
}

export type EntryList = Page<EntryListItem> & { categories: EntryCategorySummary[] }

export type Organised = { fact: ClubEventFact; openEvent: OpenEvent; actingRole: ActingRole }

/** The open events of the club that the caller organises (BR-OE5), by open event id. */
export async function organisedEvents(
  ctx: ReadContext,
  em: EntityManager,
  clubEventId?: string,
): Promise<Map<string, Organised>> {
  const facts = await clubEventFacts(ctx.container, ctx.scope, clubEventId ? { ids: [clubEventId] } : {}, em)
  if (facts.length === 0) return new Map()
  const rows = await em.find(OpenEvent, {
    ...ctx.scope,
    clubEventId: { $in: facts.map((fact) => fact.id) },
    deletedAt: null,
  })
  const byClubEvent = new Map(facts.map((fact) => [fact.id, fact]))
  const result = new Map<string, Organised>()
  for (const openEvent of rows) {
    const fact = byClubEvent.get(openEvent.clubEventId)
    if (!fact) continue
    const actingRole = organiserRole(ctx.grants, fact, openEvent.organizerPersonIds)
    if (actingRole) result.set(openEvent.id, { fact, openEvent, actingRole })
  }
  return result
}

function titleOf(row: OpenEventEntry): { title: string; subtitle: string | null } {
  if (row.kind === 'team') return { title: row.teamName ?? '—', subtitle: row.clubName ?? null }
  const name = [row.childFirstName, row.childLastName].filter(Boolean).join(' ') || '—'
  return { title: name, subtitle: row.birthYear ? String(row.birthYear) : null }
}

const matches = (row: OpenEventEntry, term: string): boolean => {
  const haystack = [
    row.teamName,
    row.clubName,
    row.childFirstName,
    row.childLastName,
    row.contactFirstName,
    row.contactLastName,
    row.contactEmail,
    row.contactPhone,
  ]
    .filter(Boolean)
    .join(' ')
    .toLocaleLowerCase('pl')
  return term
    .toLocaleLowerCase('pl')
    .split(/\s+/)
    .every((word) => haystack.includes(word))
}

/**
 * The confirmed entries of the events the caller organises (one event with `clubEventId`), filtered by category, tab
 * or state and a search term over the decrypted names. Without `clubEventId` (B-OE1) every organised event is listed.
 * Without a search term the page is cut in SQL and only its rows are decrypted (#1133); a search term (the names are
 * encrypted) and the waiting tab (ordered by the waiting numbers of several categories) read every matching row and
 * page in memory. `categories` sums the places of the listed event.
 */
export async function listEntries(ctx: ReadContext, query: EntryListQuery): Promise<EntryList | null> {
  const em = emOf(ctx.container)
  const organised = await organisedEvents(ctx, em, query.clubEventId)
  if (query.clubEventId && organised.size === 0) return null
  const openEventIds = [...organised.keys()]
  if (openEventIds.length === 0) return { ...pageOf([], query.page, query.pageSize), categories: [] }
  const states = query.state ? [query.state] : query.tab ? tabStates(query.tab) : null
  const where = {
    ...ctx.scope,
    openEventId: { $in: openEventIds },
    deletedAt: null,
    state: states ? { $in: states.filter((state) => state !== 'unconfirmed') } : { $ne: 'unconfirmed' as const },
    ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    ...(query.feeTierClaim ? { feeTierClaim: query.feeTierClaim } : {}),
    ...(query.feeState ? { feeState: query.feeState } : {}),
  }
  const orderBy = { confirmedAt: 'asc', createdAt: 'asc', id: 'asc' } as const
  const pagedInSql = !query.q && query.tab !== 'waiting'
  const total = pagedInSql ? await em.count(OpenEventEntry, where) : null
  const rows = await findWithDecryption(
    em,
    OpenEventEntry,
    where,
    pagedInSql ? { orderBy, limit: query.pageSize, offset: pageOffset(query.page, query.pageSize) } : { orderBy },
    ctx.scope,
  )
  const categories = await em.find(
    OpenEventCategory,
    { ...ctx.scope, openEventId: { $in: openEventIds } },
    { orderBy: { sortOrder: 'asc', id: 'asc' } },
  )
  const categoryById = new Map(categories.map((category) => [category.id, category]))
  const numbers = await waitingNumbersOf(
    em,
    ctx.scope,
    categories.map((category) => category.id),
  )
  const filtered = query.q ? rows.filter((row) => matches(row, query.q as string)) : rows
  const items = filtered.map((row): EntryListItem => {
    const event = organised.get(row.openEventId) as Organised
    return {
      id: row.id,
      clubEventId: event.fact.id,
      eventName: event.fact.name,
      categoryId: row.categoryId,
      categoryName: categoryById.get(row.categoryId)?.name ?? '—',
      kind: row.kind,
      state: row.state,
      tab: tabOf(row.state),
      source: row.source,
      ...titleOf(row),
      feeTierClaim: row.feeTierClaim,
      feeTier: row.feeTier ?? null,
      feeAmount: row.feeAmount ?? null,
      currency: categoryById.get(row.categoryId)?.currency ?? 'PLN',
      feeState: row.feeState,
      paidAfterClose: paidAfterClose(row),
      confirmedAt: row.confirmedAt?.toISOString() ?? null,
      closedAt: row.closedAt?.toISOString() ?? null,
      waitingNumber: numbers.get(row.id) ?? null,
      updatedAt: row.updatedAt.toISOString(),
    }
  })
  if (query.tab === 'waiting') items.sort((a, b) => (a.waitingNumber ?? 0) - (b.waitingNumber ?? 0))
  const summary = query.clubEventId
    ? await categorySummaries(
        em,
        ctx.scope,
        categories.filter((c) => !c.deletedAt),
      )
    : []
  const page =
    total === null ? pageOf(items, query.page, query.pageSize) : pageFrom(items, total, query.page, query.pageSize)
  return { ...page, categories: summary }
}

async function categorySummaries(
  em: EntityManager,
  scope: OpenEventsScope,
  categories: readonly OpenEventCategory[],
): Promise<EntryCategorySummary[]> {
  if (categories.length === 0) return []
  const rows = await em.find(
    OpenEventEntry,
    {
      ...scope,
      categoryId: { $in: categories.map((category) => category.id) },
      state: { $in: ['new', 'waiting', 'accepted'] },
      deletedAt: null,
    },
    { fields: ['id', 'categoryId', 'state'] },
  )
  return categories.map((category) => {
    const own = rows.filter((row) => row.categoryId === category.id)
    return {
      id: category.id,
      name: category.name,
      kind: category.kind,
      places: category.places ?? null,
      taken: own.filter((row) => row.state === 'accepted').length,
      waiting: own.filter((row) => row.state === 'waiting').length,
      new: own.filter((row) => row.state === 'new').length,
    }
  })
}

// --- M-OE3: one entry ---

export type EntryDetail = {
  id: string
  clubEventId: string
  eventName: string
  category: EntryCategorySummary
  kind: EntryKind
  state: EntryState
  tab: EntryTab | null
  source: 'form' | 'organiser'
  teamName: string | null
  clubName: string | null
  playersCount: number | null
  childFirstName: string | null
  childLastName: string | null
  birthYear: number | null
  childClubName: string | null
  contactFirstName: string
  contactLastName: string
  contactEmail: string
  contactPhone: string
  feeTierClaim: FeeTier
  /**
   * The fee (DD-OE09, BR-OE7; #1113): the confirmed tier, amount and cached state once accepted; `options` the
   * category's fee per tier for the accept sheet (no `member` for a team); what the organiser may do with it now.
   */
  fee: {
    tier: FeeTier | null
    amount: number | null
    currency: string
    state: FeeState
    paidAt: string | null
    paidAfterClose: boolean
    options: { tier: FeeTier; amount: number }[]
    canRecord: boolean
    canCancel: boolean
  }
  partnerClubName: string | null
  note: string | null
  decisionReason: string | null
  waitingNumber: number | null
  createdAt: string
  confirmedAt: string | null
  decidedAt: string | null
  closedAt: string | null
  updatedAt: string
  actingRole: ActingRole
  canDecide: boolean
  canWithdraw: boolean
}

/** One confirmed entry of an event the caller organises, decrypted; null otherwise (404 `entry_not_found`). */
export async function entryDetail(ctx: ReadContext, id: string): Promise<EntryDetail | null> {
  const em = emOf(ctx.container)
  const row = (
    await findWithDecryption(
      em,
      OpenEventEntry,
      { id, ...ctx.scope, deletedAt: null, state: { $ne: 'unconfirmed' } },
      {},
      ctx.scope,
    )
  ).at(0)
  if (!row) return null
  const openEvent = await em.findOne(OpenEvent, { id: row.openEventId, ...ctx.scope, deletedAt: null })
  if (!openEvent) return null
  const organised = (await organisedEvents(ctx, em, openEvent.clubEventId)).get(openEvent.id)
  const category = await em.findOne(OpenEventCategory, { id: row.categoryId, ...ctx.scope })
  if (!organised || !category) return null
  const [summary] = (await categorySummaries(em, ctx.scope, [category])) as [EntryCategorySummary]
  const numbers =
    row.state === 'waiting' ? await waitingNumbersOf(em, ctx.scope, [row.categoryId]) : new Map<string, number>()
  return {
    id: row.id,
    clubEventId: organised.fact.id,
    eventName: organised.fact.name,
    category: summary,
    kind: row.kind,
    state: row.state,
    tab: tabOf(row.state),
    source: row.source,
    teamName: row.teamName ?? null,
    clubName: row.clubName ?? null,
    playersCount: row.playersCount ?? null,
    childFirstName: row.childFirstName ?? null,
    childLastName: row.childLastName ?? null,
    birthYear: row.birthYear ?? null,
    childClubName: row.childClubName ?? null,
    contactFirstName: row.contactFirstName,
    contactLastName: row.contactLastName,
    contactEmail: row.contactEmail,
    contactPhone: row.contactPhone,
    feeTierClaim: row.feeTierClaim,
    fee: {
      tier: row.feeTier ?? null,
      amount: row.feeAmount ?? null,
      currency: category.currency,
      state: row.feeState,
      paidAt: row.feePaidAt?.toISOString() ?? null,
      paidAfterClose: paidAfterClose(row),
      options: (row.kind === 'team'
        ? (['standard', 'partner'] as const)
        : (['standard', 'member', 'partner'] as const)
      ).map((tier) => ({ tier, amount: acceptedFee(category, tier).amount })),
      canRecord: feeRecordable({ feeState: row.feeState, chargeId: row.chargeId ?? null }),
      canCancel: feeCancellable({ state: row.state, feeState: row.feeState, chargeId: row.chargeId ?? null }),
    },
    partnerClubName: openEvent.partnerClubs.find((club) => club.id === row.partnerClubId)?.name ?? null,
    note: row.note ?? null,
    decisionReason: row.decisionReason ?? null,
    waitingNumber: numbers.get(row.id) ?? null,
    createdAt: row.createdAt.toISOString(),
    confirmedAt: row.confirmedAt?.toISOString() ?? null,
    decidedAt: row.decidedAt?.toISOString() ?? null,
    closedAt: row.closedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
    actingRole: organised.actingRole,
    canDecide: (row.state === 'new' || row.state === 'waiting') && !openEvent.cancelledAt,
    canWithdraw: isWithdrawableState(row.state),
  }
}

// --- M-OE1: the Today tile ---

export type EntrySummary = { newEntries: number; waiting: number; events: number }

/** The new and waiting entries of the events the caller organises (an empty summary for an organiser of none). */
export async function entrySummary(ctx: ReadContext): Promise<EntrySummary> {
  const em = emOf(ctx.container)
  const organised = await organisedEvents(ctx, em)
  const openEventIds = [...organised.values()]
    .filter((event) => !event.openEvent.cancelledAt)
    .map((e) => e.openEvent.id)
  if (openEventIds.length === 0) return { newEntries: 0, waiting: 0, events: 0 }
  const rows = await em.find(
    OpenEventEntry,
    { ...ctx.scope, openEventId: { $in: openEventIds }, state: { $in: ['new', 'waiting'] }, deletedAt: null },
    { fields: ['id', 'state', 'openEventId'] },
  )
  return {
    newEntries: rows.filter((row) => row.state === 'new').length,
    waiting: rows.filter((row) => row.state === 'waiting').length,
    events: new Set(rows.map((row) => row.openEventId)).size,
  }
}
