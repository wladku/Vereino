// The staff reads of phase 3 (volunteer duty spec S-D2, REQ-VD13, Q-VD09; #1128): the unfilled view — the open slots of
// the coming days (at most 14) that still have free places or a volunteer asking for a swap, on the sessions the caller
// manages (a coach grant of the group or the session, a coordinator grant of the section, the club administrator) —
// and the row badge's free places per session. No names: the view counts people, the phones stay behind the logged
// "Show phones" of a coordinator.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { Scope } from '@vereino/core'
import { DutySignup, DutySlot } from '../data/entities'
import { pageOf, type Page } from '../lib/my-duties'
import { freePlaces, nextHelpRequestAt, type Audience } from '../lib/rules'
import { sessionFacts, type DutiesScope } from './directory'
import { isSectionCoordinator, managesByGrant } from './session'

const DAY = 86_400_000

export type UnfilledSlot = {
  slotId: string
  occurrenceId: string
  sectionId: string
  name: string
  startsAt: string
  endsAt: string
  capacity: number
  free: number
  audience: Audience
  /** Volunteers who asked for a swap and still hold their place (Q-VD09: the coordinator sees them here). */
  swapRequested: number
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

function slotTarget(slot: Pick<DutySlot, 'occurrenceId' | 'groupId' | 'sectionId'>) {
  return { id: slot.occurrenceId, groupId: slot.groupId, sectionId: slot.sectionId }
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
  const managed = rows.filter((slot) => managesByGrant(grants, scope, slotTarget(slot)))
  const swaps = new Map<string, number>()
  if (managed.length > 0) {
    const requests = await em.find(
      DutySignup,
      {
        ...scope,
        slotId: { $in: managed.map((slot) => slot.id) },
        status: 'swap_requested',
        active: true,
        deletedAt: null,
      },
      { fields: ['id', 'slotId'] },
    )
    for (const row of requests) swaps.set(row.slotId, (swaps.get(row.slotId) ?? 0) + 1)
  }
  const needing = managed.filter((slot) => slot.taken < slot.capacity || (swaps.get(slot.id) ?? 0) > 0)
  const sessions = await sessionFacts(container, scope, [...new Set(needing.map((slot) => slot.occurrenceId))], em)
  const items: UnfilledSlot[] = []
  for (const slot of needing) {
    const session = sessions.get(slot.occurrenceId)
    if (!session || session.status !== 'planned') continue
    const last = slot.lastHelpRequestAt ?? null
    const next = nextHelpRequestAt(last)
    items.push({
      slotId: slot.id,
      occurrenceId: slot.occurrenceId,
      sectionId: slot.sectionId,
      name: slot.name,
      startsAt: slot.startsAt.toISOString(),
      endsAt: slot.endsAt.toISOString(),
      capacity: slot.capacity,
      free: freePlaces(slot.capacity, slot.taken),
      audience: slot.audience,
      swapRequested: swaps.get(slot.id) ?? 0,
      activityName: session.activityName,
      placeLabel: session.placeLabel,
      sessionStartAt: session.startAt,
      lastHelpRequestAt: last ? last.toISOString() : null,
      nextHelpRequestAt: next && next.getTime() > now.getTime() ? next.toISOString() : null,
      canCoordinate: isSectionCoordinator(grants, scope, slotTarget(slot)),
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
    if (!managesByGrant(grants, scope, slotTarget(slot))) continue
    totals.set(slot.occurrenceId, (totals.get(slot.occurrenceId) ?? 0) + freePlaces(slot.capacity, slot.taken))
  }
  return {
    items: [...totals.entries()]
      .map(([occurrenceId, free]) => ({ occurrenceId, freePlaces: free }))
      .sort((a, b) => a.occurrenceId.localeCompare(b.occurrenceId)),
  }
}
