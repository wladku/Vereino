// `clubMilestones.groups` (#1950): the `first_group` milestone, the creation time of the club's earliest group (a
// deleted one included), read in the club's scope. Only the instant leaves; the rule is in `lib/milestones.ts`.
import type { EntityManager } from '@mikro-orm/postgresql'
import { asksFor, type ClubMilestonesContributor } from '@vereino/core'
import { Group } from '../data/entities'
import { groupsMilestones } from '../lib/milestones'

export const groupsMilestonesContributor: ClubMilestonesContributor<EntityManager> = {
  async earliest(em, scope, keys) {
    if (!asksFor(keys, 'first_group')) return {}
    const groups = await em.find(
      Group,
      { tenantId: scope.tenantId, organizationId: scope.organizationId },
      { fields: ['id', 'tenantId', 'organizationId', 'createdAt'], orderBy: { createdAt: 'asc' }, limit: 1 },
    )
    return groupsMilestones(groups, scope, keys)
  },
}
