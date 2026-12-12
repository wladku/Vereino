// The `groups` side of a section's discipline (any-discipline spec DD-AD02, Q-AD05; #1501). `club_core` owns the
// contracts (`club_core/services/discipline-contracts.ts`) and resolves them with `hasRegistration`; `groups`
// registers them in `di.ts` under the tokens `club_core` names, so the dependency stays `groups` → `club_core`.
import type { DisciplineSeederContract, DisciplineUsageContract } from '../../club_core/services/discipline-contracts'
import { Group } from '../data/entities'
import { seedDisciplineAgeCategories } from './age-categories'

/** The tokens `club_core` reads (`GROUPS_DISCIPLINE_SEEDER`, `GROUPS_DISCIPLINE_USAGE` in `discipline-contracts.ts`). */
export const GROUPS_DISCIPLINE_SEEDER = 'groups.disciplineSeeder'
export const GROUPS_DISCIPLINE_USAGE = 'groups.disciplineUsage'

export const disciplineSeeder: DisciplineSeederContract = {
  async seed(em, { tenantId, organizationId, discipline }) {
    await seedDisciplineAgeCategories(em, { tenantId, organizationId }, discipline)
  },
}

export const disciplineUsage: DisciplineUsageContract = {
  groupsUsingDiscipline(em, { tenantId, organizationId, sectionId }) {
    return em.count(Group, { tenantId, organizationId, sectionId, deletedAt: null, ageCategoryEntryId: { $ne: null } })
  },
}
