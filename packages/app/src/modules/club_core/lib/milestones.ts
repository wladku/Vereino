// The `club_core` milestone of a club's first steps (#1950): `club_created`, the creation time of the club's
// organization (exact). Pure: the contributor (`services/milestones-contributor.ts`) reads the row, this folds it.
import {
  clubMilestonesOf,
  earliestInScope,
  type ClubMilestoneKey,
  type ClubMilestones,
  type ScopedEvidence,
} from '@vereino/core'

/** The club's organization as read: its tenant, its own id as `organizationId` and its creation time. */
export type OrganizationEvidence = ScopedEvidence & { createdAt: Date | string }

export function clubCoreMilestones(
  organizations: readonly OrganizationEvidence[],
  scope: { tenantId: string; organizationId: string },
  keys: readonly ClubMilestoneKey[],
): ClubMilestones {
  return clubMilestonesOf('club_core', keys, {
    club_created: earliestInScope(organizations, scope, (row) => row.createdAt),
  })
}
