// Who sees the inspection pack of which group (season plan and inspection pack spec *Pack scope*, phase 1; #2026): a
// coach the groups they coach, a coordinator the groups of the sections they coordinate, the club administrator every
// group of the club. Any other grant (a guardian, the member's own) reaches no group. A group outside the caller's reach
// answers like an unknown one (404 `group_not_in_scope`).
import { grantContaining, hasKind, type GrantKind, type Scope } from '@vereino/core'

/** The grant kinds that reach a group's pack, least-privileged first (DD-F08). */
export const INSPECTION_KINDS: readonly GrantKind[] = ['coach', 'coordinator', 'club_admin']

export type GroupFilter = { sectionIds: string[]; groupIds: string[] }

function idsOf(scope: Scope, kind: GrantKind): string[] {
  return [...new Set(scope.flatMap((grant) => (grant.kind === kind ? (grant.ids ?? []) : [])))]
}

/**
 * The group filter of the caller's reach for the group directory: null for every group (the administrator), the
 * coordinated sections and the coached groups otherwise, or undefined when the caller reaches no group at all.
 */
export function inspectionGroupFilter(scope: Scope): GroupFilter | null | undefined {
  if (hasKind(scope, 'club_admin')) return null
  const sectionIds = idsOf(scope, 'coordinator')
  const groupIds = idsOf(scope, 'coach')
  if (sectionIds.length === 0 && groupIds.length === 0) return undefined
  return { sectionIds, groupIds }
}

/** Whether the caller's grants reach the group (its id and section) of their own club. */
export function reachesGroup(
  scope: Scope,
  group: { id: string; sectionId: string },
  club: { tenantId: string; organizationId: string },
): boolean {
  return (
    grantContaining(scope, INSPECTION_KINDS, {
      id: group.id,
      tenantId: club.tenantId,
      organizationId: club.organizationId,
      groupId: group.id,
      sectionId: group.sectionId,
    }) !== null
  )
}
