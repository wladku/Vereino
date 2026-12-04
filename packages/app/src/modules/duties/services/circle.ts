// Who hears about a slot that needs people (volunteer duty spec REQ-VD11, REQ-VD13; phase 3, #1128): the slot's circle
// — the eligible people of its audience who are not on it (a swap request, "Poproś o pomoc") — and the coordinators of
// its section on the session date. Computed per request from the session's audiences, never stored.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { DutySignup, type DutySlot } from '../data/entities'
import { sectionCoordinators, type DutiesScope } from './directory'
import type { SessionContext } from './session'

/** The person ids holding a place on the slot (`proposed`, `confirmed`, `swap_requested`). */
export async function peopleOnSlot(em: EntityManager, scope: DutiesScope, slotId: string): Promise<Set<string>> {
  const rows = await em.find(
    DutySignup,
    { ...scope, slotId, active: true, deletedAt: null },
    { fields: ['id', 'personId'] },
  )
  return new Set(rows.map((row) => row.personId))
}

/** The eligible people of the slot's audience who are not on it, sorted (the circle of a swap or a help request). */
export async function slotCircle(
  em: EntityManager,
  scope: DutiesScope,
  context: Pick<SessionContext, 'audience'>,
  slot: Pick<DutySlot, 'id' | 'audience'>,
): Promise<string[]> {
  const circle = await context.audience(slot.audience)
  const on = await peopleOnSlot(em, scope, slot.id)
  return [...circle.eligible].filter((personId) => !on.has(personId)).sort()
}

/** The coordinators of the slot's section on the session date. */
export function slotCoordinators(
  container: AwilixContainer,
  scope: DutiesScope,
  context: Pick<SessionContext, 'session'>,
  slot: Pick<DutySlot, 'sectionId'>,
  em?: EntityManager,
): Promise<string[]> {
  return sectionCoordinators(container, scope, slot.sectionId, context.session.occurrenceDate, em)
}
