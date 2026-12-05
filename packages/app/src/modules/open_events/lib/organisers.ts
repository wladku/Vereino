// Who organises an open event (open tournaments spec BR-OE5, DD-OE12, Q-OE04; #1111): the club administrators, the
// coordinators of the club event's section (every coordinator for a whole-club event) and the persons named organisers
// of the event. Pure: the grants come from the scope contract, the named persons from the open event row. The caller's
// feature `open_events.entries.manage` is checked by the route; this is the event-level rule.
import type { ActingRole, Scope } from '@vereino/core'

export type OrganisedEvent = { sectionId: string | null }

/** Whether a coordinator grant covers the event: its section, or any section for a whole-club event. */
function coordinates(grants: Scope, event: OrganisedEvent): boolean {
  return grants.some(
    (grant) =>
      grant.kind === 'coordinator' && (event.sectionId === null || (grant.ids ?? []).includes(event.sectionId)),
  )
}

/** The person the caller is (`self` grant), or null. */
export function selfPersonOf(grants: Scope): string | null {
  return grants.find((grant) => grant.kind === 'self')?.ids?.[0] ?? null
}

/** The role the caller organises the event in, the strongest first; null for anyone else (answered as 404). */
export function organiserRole(
  grants: Scope,
  event: OrganisedEvent,
  organizerPersonIds: readonly string[],
): ActingRole | null {
  if (grants.some((grant) => grant.kind === 'club_admin')) return 'club_admin'
  if (coordinates(grants, event)) return 'coordinator'
  const self = selfPersonOf(grants)
  return self !== null && organizerPersonIds.includes(self) ? 'self' : null
}

/** DD-OE12: the administrators and the coordinators of the event's section name its organisers. */
export function namesOrganisers(grants: Scope, event: OrganisedEvent): boolean {
  return grants.some((grant) => grant.kind === 'club_admin') || coordinates(grants, event)
}
