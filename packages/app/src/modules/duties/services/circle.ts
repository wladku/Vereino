// Who hears about a slot that needs people (volunteer duty spec REQ-VD11, REQ-VD13; phase 3, #1128): the slot's circle
// — the eligible people of its audience who are not on it (a swap request, "Poproś o pomoc") — and the coordinators of
// its section on the session date. Computed per request from the audiences of the slot's target (its session, or its
// club event as a whole since phase 5, #1130), never stored.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { CalendarDate } from '@vereino/core'
import { DutySignup, type DutySlot } from '../data/entities'
import type { AudienceCircle } from '../lib/eligibility'
import type { SlotAudience } from '../lib/rules'
import { clubDate, personDirectory, sectionCoordinators, type DutiesScope, type OccurrenceFact } from './directory'

/** The person ids holding a place on the slot (`proposed`, `confirmed`, `swap_requested`). */
export async function peopleOnSlot(em: EntityManager, scope: DutiesScope, slotId: string): Promise<Set<string>> {
  const rows = await em.find(
    DutySignup,
    { ...scope, slotId, active: true, deletedAt: null },
    { fields: ['id', 'personId'] },
  )
  return new Set(rows.map((row) => row.personId))
}

/** What a slot's circle is read from: the target's audiences (`SlotTarget` of the commands). */
export type CircleSource = { audience(kind: SlotAudience): Promise<AudienceCircle> }

/** The eligible people of the slot's audience who are not on it, sorted (the circle of a swap or a help request). */
export async function slotCircle(
  em: EntityManager,
  scope: DutiesScope,
  target: CircleSource,
  slot: Pick<DutySlot, 'id' | 'audience'>,
): Promise<string[]> {
  const circle = await target.audience(slot.audience)
  const on = await peopleOnSlot(em, scope, slot.id)
  return [...circle.eligible].filter((personId) => !on.has(personId)).sort()
}

/**
 * The day a slot's coordinators are read on: its session's date, or for a slot on a club event as a whole the club day
 * of its start.
 */
export function slotDay(
  session: Pick<OccurrenceFact, 'occurrenceDate'> | null,
  slot: Pick<DutySlot, 'startsAt'>,
  timeZone: string,
): CalendarDate {
  return session ? session.occurrenceDate : clubDate(slot.startsAt, timeZone)
}

/**
 * The coordinators of the slot's section on `day`. A slot on a whole-club event has no section: the club's
 * administrators manage it (`isEventCoordinator`), so they are told instead.
 */
export function slotCoordinators(
  container: AwilixContainer,
  scope: DutiesScope,
  day: CalendarDate,
  slot: Pick<DutySlot, 'sectionId' | 'clubEventId'>,
  em?: EntityManager,
): Promise<string[]> {
  if (!slot.sectionId && slot.clubEventId) {
    return personDirectory(container).roleHolderIdsOn(scope, 'club_admin', day, em)
  }
  return sectionCoordinators(container, scope, slot.sectionId, day, em)
}
