// `clubStartSteps.club_core` (club start checklist spec *Domain Vocabulary* steps 1, 2 and 9, DD-CS02; #1843): the
// settings, structure and club page steps, read in the club's own scope from `club_core`'s own rows. Only booleans
// leave: no name, bank account or phone. The rules are `clubCoreStartAnswer` in `lib/start-checklist.ts`.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { ClubStartStepsContributor } from '@vereino/core'
import { Place, Section } from '../data/entities'
import { clubCoreStartAnswer } from '../lib/start-checklist'
import { createClubCoreSettingsService } from './settings'

export const clubCoreStartStepsContributor: ClubStartStepsContributor<EntityManager> = {
  async steps(em, scope) {
    const where = { tenantId: scope.tenantId, organizationId: scope.organizationId, deletedAt: null }
    const settings = await createClubCoreSettingsService(() => em).get(scope, em)
    const activeSections = await em.count(Section, { ...where, isActive: true })
    const places = await em.count(Place, where)
    return clubCoreStartAnswer({
      shortName: settings.values.shortName,
      bankAccount: settings.publicSettings.bankAccount,
      contactPhone: settings.publicSettings.contactPhone,
      clubPagePublished: settings.publicSettings.publication.enabled,
      activeSections,
      places,
    })
  },
}
