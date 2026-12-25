// The `groups` milestone of a club's first steps (#1950): `first_group`, the creation time of the club's earliest
// group, a deleted one included (exact). Pure: the contributor reads the rows, this folds them.
import {
  clubMilestonesOf,
  earliestInScope,
  type ClubMilestoneKey,
  type ClubMilestones,
  type ScopedEvidence,
} from '@vereino/core'

export type GroupEvidence = ScopedEvidence & { createdAt: Date | string }

export function groupsMilestones(
  groups: readonly GroupEvidence[],
  scope: { tenantId: string; organizationId: string },
  keys: readonly ClubMilestoneKey[],
): ClubMilestones {
  return clubMilestonesOf('groups', keys, { first_group: earliestInScope(groups, scope, (row) => row.createdAt) })
}
