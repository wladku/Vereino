// The `groups` side of a section's discipline (any-discipline spec DD-AD02, DD-AD09, Q-AD05; #1501, #1502). `club_core`
// owns the seeder and usage contracts (`club_core/services/discipline-contracts.ts`) and resolves them with
// `hasRegistration`; `groups` registers them in `di.ts` under the tokens `club_core` names, so the dependency stays
// `groups` → `club_core`. `groups.sectionLevels` is `groups`' own optional seam for E47 (DD-AD09): the level entries of a
// section's discipline, read in the caller's club scope.
import type { AwilixContainer } from 'awilix'
import { disciplineTemplate, type DisciplineId } from '@vereino/core'
import type { DisciplineSeederContract, DisciplineUsageContract } from '../../club_core/services/discipline-contracts'
import { Group } from '../data/entities'
import { seedDisciplineAgeCategories } from './age-categories'
import { findSections } from './directory'
import { listLevels, seedDisciplineLevels } from './levels'

/** The tokens `club_core` reads (`GROUPS_DISCIPLINE_SEEDER`, `GROUPS_DISCIPLINE_USAGE` in `discipline-contracts.ts`). */
export const GROUPS_DISCIPLINE_SEEDER = 'groups.disciplineSeeder'
export const GROUPS_DISCIPLINE_USAGE = 'groups.disciplineUsage'
/** The token of the section level read (DD-AD09). */
export const GROUPS_SECTION_LEVELS = 'groups.sectionLevels'

export const disciplineSeeder: DisciplineSeederContract = {
  async seed(em, { tenantId, organizationId, discipline }) {
    await seedDisciplineAgeCategories(em, { tenantId, organizationId }, discipline)
    await seedDisciplineLevels(em, { tenantId, organizationId }, discipline)
  },
}

export const disciplineUsage: DisciplineUsageContract = {
  groupsUsingDiscipline(em, { tenantId, organizationId, sectionId }) {
    return em.count(Group, {
      tenantId,
      organizationId,
      sectionId,
      deletedAt: null,
      $or: [{ ageCategoryEntryId: { $ne: null } }, { levelEntryId: { $ne: null } }],
    })
  },
}

export type SectionLevelsQuery = { tenantId: string; organizationId: string; sectionId: string }

export type SectionLevel = { id: string; value: string; label: string }

export type SectionLevelsContract = {
  /**
   * The level entries of the section's discipline in the dictionary's order, with the discipline; null for a section
   * that is not a live section of the club. A discipline without levels (football) answers an empty list.
   */
  levelsOfSection(query: SectionLevelsQuery): Promise<{ discipline: DisciplineId; items: SectionLevel[] } | null>
}

export function createSectionLevels(container: AwilixContainer): SectionLevelsContract {
  return {
    async levelsOfSection({ tenantId, organizationId, sectionId }) {
      const scope = { tenantId, organizationId }
      const section = (await findSections(container, scope, [sectionId])).get(sectionId)
      if (!section) return null
      const discipline = disciplineTemplate(section.discipline).id
      const items = await listLevels(container, scope, discipline)
      return { discipline, items: items.map(({ id, value, label }) => ({ id, value, label })) }
    },
  }
}
