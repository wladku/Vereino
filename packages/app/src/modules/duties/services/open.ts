// The staff reads of phase 3 (volunteer duty spec S-D2, REQ-VD13, Q-VD09; #1128): the unfilled view — the open slots of
// the coming days (at most 14) that still have free places or a volunteer asking for a swap, on the sessions the caller
// manages (vocabulary *Staff of the session*: a coach grant of the group or the session, a coordinator grant of the
// section, the club administrator, or a coach or assistant on the group's roster that day or the assigned coach; the
// roster part is read from one batch of the caller's memberships, #1174) — and the row badge's free places per session.
// No names: the view counts people, the phones stay behind the logged "Show phones" of a coordinator. A slot on a club
// event as a whole (phase 5, #1130) is listed for the event's coordinator (the one who manages it) while the event is
// planned with a planned part, under the event's name and linked to its first planned part's session page (it shows on
// every part's page); the row badge counts session slots only, so an event slot is not counted once per part (#1174).
// An event slot's stored section is the event's: `activities` refuses a section change while the event has a live part
// (`club_event_section_fixed`), and an event without a planned part has no open slot (`duties.club_event.changed`).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { Scope } from '@vereino/core'
import { DutySignup, DutySlot } from '../data/entities'
import { pageOf, type Page } from '../lib/my-duties'
import { rosterStaffSessions } from '../lib/eligibility'
import { freePlaces, nextHelpRequestAt, type SlotAudience } from '../lib/rules'
import {
  clubEventParts,
  membershipsOf,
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

/**
 * The sessions among `sessions` the caller is roster staff of (a coach or assistant of the group that day, or the
 * assigned coach), from one read of the caller's memberships over the sessions' dates; only the sessions their grants
 * do not already cover are asked about.
 */
async function rosterStaffOf(
  container: AwilixContainer,
  scope: DutiesScope,
  personId: string | null,
  sessions: readonly OccurrenceFact[],
  em: EntityManager,
): Promise<Set<string>> {
  if (!personId || sessions.length === 0) return new Set<string>()
  const dates = sessions.map((session) => session.occurrenceDate).sort()
  const memberships = await membershipsOf(
    container,
    scope,
    [personId],
    { from: dates[0], to: dates[dates.length - 1] },
    em,
  )
  return rosterStaffSessions(personId, memberships, sessions)
}

/** The session slots the caller manages: by grant (the slot's snapshots), else as roster staff of the session. */
async function managedSessionSlots(
  container: AwilixContainer,
  scope: DutiesScope,
  grants: Scope,
  personId: string | null,
  slots: readonly Pick<DutySlot, 'id' | 'occurrenceId' | 'groupId' | 'sectionId'>[],
  sessions: ReadonlyMap<string, OccurrenceFact>,
  em: EntityManager,
): Promise<Set<string>> {
  const managed = new Set<string>()
  const ungranted = new Map<string, OccurrenceFact>()
  for (const slot of slots) {
    if (!slot.occurrenceId) continue
    if (managesByGrant(grants, scope, sessionOf(slot))) managed.add(slot.id)
    else {
      const session = sessions.get(slot.occurrenceId)
      if (session) ungranted.set(session.id, session)
    }
  }
  const roster = await rosterStaffOf(container, scope, personId, [...ungranted.values()], em)
  for (const slot of slots) if (slot.occurrenceId && roster.has(slot.occurrenceId)) managed.add(slot.id)
  return managed
}

/** S-D2: one page of the unfilled slots of the coming `days` on the sessions the caller manages, earliest first. */
export async function readOpenSlots(
  container: AwilixContainer,
  scope: DutiesScope,
  grants: Scope,
  personId: string | null,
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
  const occurrenceIds = [...new Set(rows.flatMap((slot) => (slot.occurrenceId ? [slot.occurrenceId] : [])))]
  const sessions = await sessionFacts(container, scope, occurrenceIds, em)
  const sessionManaged = await managedSessionSlots(container, scope, grants, personId, rows, sessions, em)
  // A slot on a club event as a whole: its coordinator manages it.
  const managed = rows.filter((slot) =>
    slot.clubEventId ? isSlotCoordinator(grants, scope, slot) : sessionManaged.has(slot.id),
  )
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
 * The row badge: the free places of the open, not yet started slots of each listed session the caller manages (by
 * grant, or as roster staff of the session; #1174); a session outside the caller's scope (or of another club) is left
 * out, one without open slots too.
 */
export async function readFreePlaceCounts(
  container: AwilixContainer,
  scope: DutiesScope,
  grants: Scope,
  personId: string | null,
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
  const ungranted = [
    ...new Set(
      rows.flatMap((slot) =>
        slot.occurrenceId && !managesByGrant(grants, scope, sessionOf(slot)) ? [slot.occurrenceId] : [],
      ),
    ),
  ]
  const sessions = personId ? await sessionFacts(container, scope, ungranted, em) : new Map<string, OccurrenceFact>()
  const managed = await managedSessionSlots(container, scope, grants, personId, rows, sessions, em)
  const totals = new Map<string, number>()
  for (const slot of rows) {
    if (!slot.occurrenceId || !managed.has(slot.id)) continue
    totals.set(slot.occurrenceId, (totals.get(slot.occurrenceId) ?? 0) + freePlaces(slot.capacity, slot.taken))
  }
  return {
    items: [...totals.entries()]
      .map(([occurrenceId, free]) => ({ occurrenceId, freePlaces: free }))
      .sort((a, b) => a.occurrenceId.localeCompare(b.occurrenceId)),
  }
}
