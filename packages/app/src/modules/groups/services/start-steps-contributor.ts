// `clubStartSteps.groups` (club start checklist spec *Domain Vocabulary* steps 3 and 4, DD-CS02; #1843): the season and
// groups steps of the "Start of the club" widget, read in the club's own scope from `groups`' own rows. The club's
// today comes from `club_core`'s settings service (`clubToday`). Only booleans leave; rules in `lib/start-steps.ts`.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { ClubStartStepsContributor } from '@vereino/core'
import { Group, Season } from '../data/entities'
import { groupsStartAnswer } from '../lib/start-steps'
import { clubToday } from './club-clock'

export function createGroupsStartStepsContributor(
  container: AwilixContainer,
): ClubStartStepsContributor<EntityManager> {
  return {
    async steps(em, scope) {
      const where = { tenantId: scope.tenantId, organizationId: scope.organizationId, deletedAt: null }
      const today = await clubToday(container, scope, new Date(), em)
      const currentOrLaterSeasons = await em.count(Season, { ...where, endsOn: { $gte: today } })
      const activeGroups = await em.count(Group, { ...where, isActive: true })
      return groupsStartAnswer({ currentOrLaterSeasons, activeGroups })
    },
  }
}
