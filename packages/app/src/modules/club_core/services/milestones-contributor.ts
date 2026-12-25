// `clubMilestones.club_core` (#1950): the `club_created` milestone, the creation time of the club's own organization,
// read in the club's scope (a deleted organization included). Only the instant leaves; the rule is in
// `lib/milestones.ts`.
import type { EntityManager } from '@mikro-orm/postgresql'
import { asksFor, type ClubMilestonesContributor } from '@vereino/core'
import { clubOrganizationCreatedAt } from '../data/queries'
import { clubCoreMilestones } from '../lib/milestones'

export const clubCoreMilestonesContributor: ClubMilestonesContributor<EntityManager> = {
  async earliest(em, scope, keys) {
    if (!asksFor(keys, 'club_created')) return {}
    return clubCoreMilestones(await clubOrganizationCreatedAt(em, scope), scope, keys)
  },
}
