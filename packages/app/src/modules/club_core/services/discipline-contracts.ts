// The optional `groups` contracts a section's discipline needs (any-discipline spec DD-AD02, Q-AD05, *Architecture*;
// #1501). `groups` requires `club_core`, never the reverse, so `club_core` declares them and reads them through DI
// with `hasRegistration` — the pattern of `groups.sectionUsage`. Without `groups` no group can carry a category, so an
// absent seeder seeds nothing and an absent usage check finds nothing.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { DisciplineId } from '@vereino/core'

/** DI token under which `groups` registers its `DisciplineSeederContract` (`groups/di.ts`). */
export const GROUPS_DISCIPLINE_SEEDER = 'groups.disciplineSeeder'
/**
 * DI token under which `activities` registers its `DisciplineSeederContract` (`activities/di.ts`; DD-AD11, #1503): the
 * attendance policy row of `competition` for a discipline whose template offers it.
 */
export const ACTIVITIES_DISCIPLINE_SEEDER = 'activities.disciplineSeeder'
/** DI token under which `groups` registers its `DisciplineUsageContract` (`groups/di.ts`). */
export const GROUPS_DISCIPLINE_USAGE = 'groups.disciplineUsage'

export type DisciplineSeedQuery = { tenantId: string; organizationId: string; discipline: DisciplineId }

export type DisciplineSeederContract = {
  /**
   * Creates the club's dictionaries of the discipline from its template when they do not exist yet (idempotent: an
   * existing dictionary is never touched). Writes with `em`, the caller's EntityManager, inside the section command's
   * transaction, so a failing seed rolls the section change back.
   */
  seed(em: EntityManager, query: DisciplineSeedQuery): Promise<void>
}

export type DisciplineUsageQuery = { tenantId: string; organizationId: string; sectionId: string }

export type DisciplineUsageContract = {
  /**
   * The number of live groups of the section that carry an age category (or, later, a level) of the section's
   * discipline — the groups that block a discipline change (409 `section_discipline_in_use`). Reads with `em`, the
   * caller's EntityManager, inside the command's transaction.
   */
  groupsUsingDiscipline(em: EntityManager, query: DisciplineUsageQuery): Promise<number>
}

/** Every registered discipline seeder: `groups` (dictionaries) and `activities` (the competition policy row). */
export function disciplineSeederContracts(container: AwilixContainer): DisciplineSeederContract[] {
  return [GROUPS_DISCIPLINE_SEEDER, ACTIVITIES_DISCIPLINE_SEEDER].flatMap((token) =>
    container.hasRegistration(token) ? [container.resolve<DisciplineSeederContract>(token)] : [],
  )
}

/** The registered usage check, or null when `groups` is not enabled. */
export function disciplineUsageContract(container: AwilixContainer): DisciplineUsageContract | null {
  if (!container.hasRegistration(GROUPS_DISCIPLINE_USAGE)) return null
  return container.resolve<DisciplineUsageContract>(GROUPS_DISCIPLINE_USAGE)
}
