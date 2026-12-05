// The services behind the entry commands of `open_events` (open tournaments spec DD-OE07, DD-OE08, DD-OE14, REQ-OE08,
// R27, R28; #1112): the open event a public sign-up route names, the waiting numbers, the organisers' notices of a new
// entry, a withdrawn one and a freed place, and the deletion of entries with their links (the retention jobs and the
// operator's erasure). No command is registered here, so `di.ts` and the subscribers may load it.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { ClubEventFact } from '../../activities/services/club-event-facts'
import {
  OpenEvent,
  OpenEventCategory,
  OpenEventCategoryStats,
  OpenEventEntry,
  OpenEventStanding,
} from '../data/entities'
import { signupState, type SignupState } from '../lib/board'
import {
  entryCounts,
  freedCategories,
  freedPlaceKey,
  signupAllowedOnInstance,
  waitingNumbers,
  type CountedEntry,
} from '../lib/entries'
import { clubEntriesHref, clubEntryHref } from '../lib/paths'
import {
  clubEventFact,
  clubEventFacts,
  clubSettings,
  clubToday,
  organiserUserIds,
  publicSite,
  type OpenEventsScope,
} from './directory'
import { deleteLinksOf } from './links'
import { notifyOrganisers } from './mail'

export type PublicTarget = {
  scope: OpenEventsScope
  clubName: string
  fact: ClubEventFact
  openEvent: OpenEvent
  categories: OpenEventCategory[]
  state: SignupState
  timeZone: string
}

/**
 * The open event a public route names: the club from the one slug lookup of `clubCorePublicSite` (D-024/D-026), the
 * event from `activities.clubEventFacts` by slug within that club, its sign-up row and categories. Null for an unknown
 * club or event, a club that publishes no events, a non-public event or one without sign-up switched on. `state` is
 * `closed` on an instance where sign-up may not run (Q-OE11).
 */
export async function publicTarget(
  container: AwilixContainer,
  clubSlug: string,
  eventSlug: string,
  em: EntityManager,
  now: Date = new Date(),
): Promise<PublicTarget | null> {
  const club = await publicSite(container).clubFrame(clubSlug)
  if (club.status !== 'ok' || !club.value.publishedBlocks.includes('events')) return null
  const scope: OpenEventsScope = { tenantId: club.value.tenantId, organizationId: club.value.organizationId }
  const fact = (await clubEventFacts(container, scope, { slug: eventSlug }, em)).at(0)
  if (!fact?.isPublic) return null
  const openEvent = await em.findOne(OpenEvent, { ...scope, clubEventId: fact.id, deletedAt: null })
  if (!openEvent?.signupEnabled) return null
  const [categories, settings] = await Promise.all([
    em.find(
      OpenEventCategory,
      { ...scope, openEventId: openEvent.id, deletedAt: null },
      { orderBy: { sortOrder: 'asc', createdAt: 'asc', id: 'asc' } },
    ),
    clubSettings(container, scope),
  ])
  const state = signupState(
    {
      signupEnabled: openEvent.signupEnabled,
      signupClosesAt: openEvent.signupClosesAt ?? null,
      cancelledAt: openEvent.cancelledAt ?? null,
    },
    fact,
    now,
  )
  return {
    scope,
    clubName: club.value.club.name,
    fact,
    openEvent,
    categories,
    state: state === 'open' && !signupAllowedOnInstance(process.env) ? 'closed' : state,
    timeZone: settings.timeZone,
  }
}

/** The waiting number of one entry among its category's waiting list (DD-OE08), or null. */
export async function waitingNumberOf(
  em: EntityManager,
  scope: OpenEventsScope,
  row: Pick<OpenEventEntry, 'id' | 'categoryId' | 'state'>,
): Promise<number | null> {
  if (row.state !== 'waiting') return null
  return (await waitingNumbersOf(em, scope, [row.categoryId])).get(row.id) ?? null
}

/** The waiting numbers of every waiting entry of the categories among `categoryIds`. */
export async function waitingNumbersOf(
  em: EntityManager,
  scope: OpenEventsScope,
  categoryIds: readonly string[],
): Promise<Map<string, number>> {
  if (categoryIds.length === 0) return new Map()
  const rows = await em.find(
    OpenEventEntry,
    { ...scope, categoryId: { $in: [...categoryIds] }, state: 'waiting', deletedAt: null },
    { fields: ['id', 'categoryId', 'waitingSince'] },
  )
  return waitingNumbers(
    rows.map((row) => ({ id: row.id, categoryId: row.categoryId, waitingSince: row.waitingSince ?? null })),
  )
}

/** The names an entry's e-mails and notices carry: the event and the category (never a person). */
export async function mailNames(
  container: AwilixContainer,
  scope: OpenEventsScope,
  openEvent: Pick<OpenEvent, 'clubEventId'>,
  category: Pick<OpenEventCategory, 'name'>,
  em?: EntityManager,
): Promise<{ eventName: string; categoryName: string }> {
  const fact = await clubEventFact(container, scope, openEvent.clubEventId, em)
  return { eventName: fact?.name ?? '—', categoryName: category.name }
}

const NOTICE_TYPES = {
  new: 'open_events.entry_new',
  withdrawn: 'open_events.entry_withdrawn',
  paid_after_cancel: 'open_events.paid_fee_after_cancel',
} as const

/**
 * REQ-OE07: tells the organisers of the event about a confirmed entry, one the entrant withdrew, or (DD-OE09, #1113) a
 * closed entry whose fee was paid — a refund follows the club's own rule through the treasurer.
 */
export async function noticeEntry(
  container: AwilixContainer,
  scope: OpenEventsScope,
  input: { entryId: string; openEventId: string; categoryId: string; kind: keyof typeof NOTICE_TYPES },
): Promise<boolean> {
  const em = container.resolve<EntityManager>('em').fork()
  const openEvent = await em.findOne(OpenEvent, { id: input.openEventId, ...scope })
  const category = await em.findOne(OpenEventCategory, { id: input.categoryId, ...scope })
  if (!openEvent || !category) return false
  const fact = await clubEventFact(container, scope, openEvent.clubEventId, em)
  if (!fact) return false
  const today = clubToday(await clubSettings(container, scope))
  const userIds = await organiserUserIds(
    container,
    scope,
    { ...fact, organizerPersonIds: openEvent.organizerPersonIds },
    today,
    em,
  )
  return notifyOrganisers(container, scope, {
    type: NOTICE_TYPES[input.kind],
    userIds,
    variables: { event: fact.name, category: category.name },
    sourceEntityType: 'open_events:open_event_entry',
    sourceEntityId: input.entryId,
    linkHref: clubEntryHref(input.entryId),
    groupKey: `open_events:${input.kind}:${input.entryId}`,
  })
}

/**
 * REQ-OE08: counts the places of the categories with a waiting list (only `categoryIds` when given) and tells the
 * organisers of each category with a free place, once per category and club day (the group key carries the day; the
 * platform refreshes an existing notice instead of adding a second). Returns the ids of the categories announced.
 */
export async function announceFreedPlaces(
  container: AwilixContainer,
  scope: OpenEventsScope,
  categoryIds?: readonly string[],
): Promise<string[]> {
  const em = container.resolve<EntityManager>('em').fork()
  const waiting = await em.find(
    OpenEventEntry,
    { ...scope, state: 'waiting', deletedAt: null, ...(categoryIds ? { categoryId: { $in: [...categoryIds] } } : {}) },
    { fields: ['id', 'categoryId'] },
  )
  if (waiting.length === 0) return []
  const waitingCount = new Map<string, number>()
  for (const row of waiting) waitingCount.set(row.categoryId, (waitingCount.get(row.categoryId) ?? 0) + 1)
  const categories = await em.find(OpenEventCategory, {
    ...scope,
    id: { $in: [...waitingCount.keys()] },
    deletedAt: null,
  })
  const accepted = await em.find(
    OpenEventEntry,
    { ...scope, state: 'accepted', categoryId: { $in: categories.map((row) => row.id) }, deletedAt: null },
    { fields: ['id', 'categoryId'] },
  )
  const taken = new Map<string, number>()
  for (const row of accepted) taken.set(row.categoryId, (taken.get(row.categoryId) ?? 0) + 1)
  const free = new Set(
    freedCategories(
      categories.map((row) => ({
        id: row.id,
        places: row.places ?? null,
        taken: taken.get(row.id) ?? 0,
        waiting: waitingCount.get(row.id) ?? 0,
      })),
    ),
  )
  if (free.size === 0) return []
  const today = clubToday(await clubSettings(container, scope))
  const announced: string[] = []
  for (const category of categories.filter((row) => free.has(row.id))) {
    const openEvent = await em.findOne(OpenEvent, { id: category.openEventId, ...scope, deletedAt: null })
    if (!openEvent || openEvent.cancelledAt) continue
    const fact = await clubEventFact(container, scope, openEvent.clubEventId, em)
    if (!fact) continue
    const userIds = await organiserUserIds(
      container,
      scope,
      { sectionId: fact.sectionId, organizerPersonIds: openEvent.organizerPersonIds },
      today,
      em,
    )
    const sent = await notifyOrganisers(container, scope, {
      type: 'open_events.place_freed',
      userIds,
      variables: { event: fact.name, category: category.name },
      sourceEntityType: 'open_events:category',
      sourceEntityId: category.id,
      linkHref: clubEntriesHref(fact.id, 'waiting'),
      groupKey: `open_events:${freedPlaceKey(category.id, today)}`,
    })
    if (sent) announced.push(category.id)
  }
  return announced
}

/**
 * Deletes the entries among `ids` with their links and their standings rows (R27, R28, the operator's erasure; phase 4,
 * #1114); the check-in lives on the entry row and goes with it. Returns how many entries went.
 */
export async function deleteEntries(
  em: EntityManager,
  scope: OpenEventsScope,
  ids: readonly string[],
): Promise<number> {
  if (ids.length === 0) return 0
  await deleteLinksOf(em, scope, ids)
  await em.nativeDelete(OpenEventStanding, { ...scope, entryId: { $in: [...ids] } })
  return em.nativeDelete(OpenEventEntry, { ...scope, id: { $in: [...ids] } })
}

/**
 * DD-OE14, R28: before the entries of an ended event go, each category keeps the counts of its entries
 * (`open_events_category_stats`, one row per category; with the players checked in, #1114); then the entries, their
 * links and their standings rows are deleted. A rerun adds
 * to the row's counts: the entries it counted before were deleted in the same transaction, so it counts only entries
 * it has not counted yet. Returns how many entries went.
 */
export async function retireEventEntries(
  em: EntityManager,
  scope: OpenEventsScope,
  openEventId: string,
  at: Date,
): Promise<number> {
  const rows = await em.find(
    OpenEventEntry,
    { ...scope, openEventId },
    { fields: ['id', 'categoryId', 'state', 'confirmedAt', 'kind', 'checkedInAt', 'checkedInPlayers'] },
  )
  if (rows.length === 0) return 0
  const byCategory = new Map<string, CountedEntry[]>()
  for (const row of rows) {
    const list = byCategory.get(row.categoryId) ?? []
    list.push({
      state: row.state,
      confirmedAt: row.confirmedAt ?? null,
      kind: row.kind,
      checkedInAt: row.checkedInAt ?? null,
      checkedInPlayers: row.checkedInPlayers ?? null,
    })
    byCategory.set(row.categoryId, list)
  }
  for (const [categoryId, list] of byCategory) {
    const counts = entryCounts(list)
    const existing = await em.findOne(OpenEventCategoryStats, { ...scope, categoryId, deletedAt: null })
    const values = {
      entriesConfirmed: counts.confirmed + (existing?.entriesConfirmed ?? 0),
      entriesAccepted: counts.accepted + (existing?.entriesAccepted ?? 0),
      entriesRejected: counts.rejected + (existing?.entriesRejected ?? 0),
      entriesWithdrawn: counts.withdrawn + (existing?.entriesWithdrawn ?? 0),
      playersCheckedIn: counts.playersCheckedIn + (existing?.playersCheckedIn ?? 0),
      computedAt: at,
      updatedAt: at,
    }
    if (existing) {
      em.assign(existing, values)
    } else {
      em.persist(em.create(OpenEventCategoryStats, { ...scope, categoryId, createdAt: at, ...values }))
    }
  }
  await em.flush()
  return deleteEntries(
    em,
    scope,
    rows.map((row) => row.id),
  )
}

/** R28: the open events of the club whose event ended (or, without an end, was cancelled) at or before `cutoff`. */
export async function endedOpenEvents(em: EntityManager, scope: OpenEventsScope, cutoff: Date): Promise<OpenEvent[]> {
  return em.find(OpenEvent, {
    ...scope,
    $or: [{ eventEndsAt: { $lte: cutoff } }, { eventEndsAt: null, cancelledAt: { $lte: cutoff } }],
  })
}
