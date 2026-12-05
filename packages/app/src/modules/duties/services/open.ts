// The staff reads of phase 3 (volunteer duty spec S-D2, REQ-VD13, Q-VD09; #1128): the unfilled view — the open slots of
// the coming days (at most 14) that still have free places or a volunteer asking for a swap, on the sessions the caller
// manages (a coach grant of the group or the session, a coordinator grant of the section, the club administrator) —
// and the row badge's free places per session. No names: the view counts people, the phones stay behind the logged
// "Show phones" of a coordinator. A slot on a club event as a whole (phase 5, #1130) is listed for the event's coordinator
// (the one who manages it) while the event is planned with a planned part, under the event's name and linked to its first
// planned part's session page (it shows on every part's page); the row badge counts session slots only, so an event slot
// is not counted once per part.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { Scope } from '@vereino/core'
import { DutySignup, DutySlot } from '../data/entities'
import { pageOf, type Page } from '../lib/my-duties'
import { freePlaces, nextHelpRequestAt, type SlotAudience } from '../lib/rules'
import {
  clubEventParts,
  sessionFacts,
  type ClubEventPartsFact,
  type DutiesScope,
  type OccurrenceFact,
} from './directory'
import { isSlotCoordinator, managesByGrant } from './session'

const DAY = 86_400_000

export type UnfilledSlot = {
  slotId: string
  /** The session the slot shows on: its own, or for a slot on a club event its first planned part. */
  occurrenceId: string
  /** Set for a slot on a club event as a whole (phase 5). */
  clubEventId: string | null
  sectionId: string | null
  name: string
  startsAt: string
  endsAt: string
  capacity: number
  free: number
  audience: SlotAudience
  /** Volunteers who asked for a swap and still hold their place (Q-VD09: the coordinator sees them here). */
  swapRequested: number
  /** Assignments waiting for the person's answer (phase 4, #1129); they hold their places meanwhile. */
  assignmentsWaiting: number
  activityName: string | null
  placeLabel: string | null
  sessionStartAt: string
  lastHelpRequestAt: string | null
  /** When the next "Poproś o pomoc" may go; null: now. */
  nextHelpRequestAt: string | null
  /** The caller coordinates the slot's section: "Show phones". */
  canCoordinate: boolean
}

export type OpenQuery = { sectionId: string | null; days: number; page: number; pageSize: number }

/** A session slot as the grant check reads its session (its group and section snapshots). */
function sessionOf(slot: Pick<DutySlot, 'occurrenceId' | 'groupId' | 'sectionId'>) {
  return { id: slot.occurrenceId ?? '', groupId: slot.groupId ?? '', sectionId: slot.sectionId ?? '' }
}

/** Staff of a session slot's session by grant; for a slot on a club event its coordinator. */
function manages(grants: Scope, scope: DutiesScope, slot: DutySlot): boolean {
  if (slot.clubEventId) return isSlotCoordinator(grants, scope, slot)
  return slot.occurrenceId ? managesByGrant(grants, scope, sessionOf(slot)) : false
}

/** S-D2: one page of the unfilled slots of the coming `days` on the sessions the caller manages, earliest first. */
export async function readOpenSlots(
  container: AwilixContainer,
  scope: DutiesScope,
  grants: Scope,
  query: OpenQuery,
  now: Date = new Date(),
): Promise<Page<UnfilledSlot>> {
  const em = container.resolve<EntityManager>('em').fork()
  const rows = await em.find(
    DutySlot,
    {
      ...scope,
      status: 'open',
      deletedAt: null,
      startsAt: { $gt: now, $lte: new Date(now.getTime() + query.days * DAY) },
      ...(query.sectionId ? { sectionId: query.sectionId } : {}),
    },
    { orderBy: { startsAt: 'asc', name: 'asc', id: 'asc' } },
  )
  const managed = rows.filter((slot) => manages(grants, scope, slot))
  const swaps = new Map<string, number>()
  const waiting = new Map<string, number>()
  if (managed.length > 0) {
    const requests = await em.find(
      DutySignup,
      {
        ...scope,
        slotId: { $in: managed.map((slot) => slot.id) },
        status: { $in: ['swap_requested', 'proposed'] },
        active: true,
        deletedAt: null,
      },
      { fields: ['id', 'slotId', 'status'] },
    )
    for (const row of requests) {
      const counts = row.status === 'proposed' ? waiting : swaps
      counts.set(row.slotId, (counts.get(row.slotId) ?? 0) + 1)
    }
  }
  const needing = managed.filter((slot) => slot.taken < slot.capacity || (swaps.get(slot.id) ?? 0) > 0)
  const occurrenceIds = [...new Set(needing.flatMap((slot) => (slot.occurrenceId ? [slot.occurrenceId] : [])))]
  const sessions = await sessionFacts(container, scope, occurrenceIds, em)
  const events = new Map<string, ClubEventPartsFact>()
  for (const clubEventId of new Set(needing.flatMap((slot) => (slot.clubEventId ? [slot.clubEventId] : [])))) {
    const event = await clubEventParts(container, scope, clubEventId, em)
    if (event) events.set(clubEventId, event)
  }
  // The planned session a slot shows on: its own, or the first planned part of its planned club event.
  const shownOn = (slot: DutySlot): { session: OccurrenceFact; event: ClubEventPartsFact | null } | null => {
    if (slot.clubEventId) {
      const event = events.get(slot.clubEventId)
      const part = event?.status === 'planned' ? event.sessions.find((row) => row.status === 'planned') : undefined
      return event && part ? { session: part, event } : null
    }
    const session = slot.occurrenceId ? sessions.get(slot.occurrenceId) : undefined
    return session?.status === 'planned' ? { session, event: null } : null
  }
  const items: UnfilledSlot[] = []
  for (const slot of needing) {
    const shown = shownOn(slot)
    if (!shown) continue
    const { session, event } = shown
    const last = slot.lastHelpRequestAt ?? null
    const next = nextHelpRequestAt(last)
    items.push({
      slotId: slot.id,
      occurrenceId: session.id,
      clubEventId: slot.clubEventId ?? null,
      sectionId: slot.sectionId ?? null,
      name: slot.name,
      startsAt: slot.startsAt.toISOString(),
      endsAt: slot.endsAt.toISOString(),
      capacity: slot.capacity,
      free: freePlaces(slot.capacity, slot.taken),
      audience: slot.audience,
      swapRequested: swaps.get(slot.id) ?? 0,
      assignmentsWaiting: waiting.get(slot.id) ?? 0,
      activityName: event ? event.name : session.activityName,
      placeLabel: session.placeLabel,
      sessionStartAt: session.startAt,
      lastHelpRequestAt: last ? last.toISOString() : null,
      nextHelpRequestAt: next && next.getTime() > now.getTime() ? next.toISOString() : null,
      canCoordinate: isSlotCoordinator(grants, scope, slot),
    })
  }
  return pageOf(items, query.page, query.pageSize)
}

export type SessionCount = { occurrenceId: string; freePlaces: number }

/**
 * The row badge: the free places of the open, not yet started slots of each listed session the caller manages; a
 * session outside the caller's scope (or of another club) is left out, one without open slots too.
 */
export async function readFreePlaceCounts(
  container: AwilixContainer,
  scope: DutiesScope,
  grants: Scope,
  occurrenceIds: readonly string[],
  now: Date = new Date(),
): Promise<{ items: SessionCount[] }> {
  if (occurrenceIds.length === 0) return { items: [] }
  const em = container.resolve<EntityManager>('em').fork()
  const rows = await em.find(
    DutySlot,
    { ...scope, occurrenceId: { $in: [...occurrenceIds] }, status: 'open', deletedAt: null, startsAt: { $gt: now } },
    { fields: ['id', 'occurrenceId', 'groupId', 'sectionId', 'capacity', 'taken'] },
  )
  const totals = new Map<string, number>()
  for (const slot of rows) {
    if (!slot.occurrenceId || !managesByGrant(grants, scope, sessionOf(slot))) continue
    totals.set(slot.occurrenceId, (totals.get(slot.occurrenceId) ?? 0) + freePlaces(slot.capacity, slot.taken))
  }
  return {
    items: [...totals.entries()]
      .map(([occurrenceId, free]) => ({ occurrenceId, freePlaces: free }))
      .sort((a, b) => a.occurrenceId.localeCompare(b.occurrenceId)),
  }
}
