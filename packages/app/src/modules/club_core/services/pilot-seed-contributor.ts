// `club_core.pilotSeed.club_core` (pilot club seed spec PL-D04, PL-D05; #968): the club's display data, its main place
// and the section of a pilot club, written through the module's entities without events (the commands need a signed-in
// club administrator, and the seed notifies nobody). The preflight reports a club that already has a section. With the
// profile's `lifts` flag (#1686) the club's parent lifts switch is turned on, once (`lifts:switch`): switching on
// reconciles nothing, only switching off does.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { PilotSeedContributor } from '@/modules/foundation'
import { ClubSettings, Place, Section } from '../data/entities'
import { ensureClubSettingsRow } from '../data/queries'

const MODULE = 'club_core'

export const clubCorePilotSeedContributor: PilotSeedContributor = {
  module: MODULE,
  async preflight(em: EntityManager, scope) {
    const sections = await em.count(Section, { ...scope, deletedAt: null })
    return sections > 0 ? ['club_core_sections'] : []
  },
  steps: [
    {
      name: 'club_core.club',
      async apply(em, { scope }, plan, ledger) {
        await ledger.ensure(em, { key: plan.club.key, module: MODULE, entity: 'ClubSettings' }, async () => {
          await ensureClubSettingsRow(em, scope)
          const settings = await em.findOneOrFail(ClubSettings, { ...scope, deletedAt: null })
          settings.shortName = plan.club.shortName
          settings.publicDescription = plan.club.description
          settings.accentColor = plan.club.accentColor
          settings.contactPhone = plan.club.contactPhone
          settings.updatedAt = new Date()
          await em.flush()
          return settings.id
        })
        await ledger.ensure(em, { key: plan.mainPlace.key, module: MODULE, entity: 'Place' }, async () => {
          const place = em.create(Place, {
            ...scope,
            kind: 'pitch',
            name: plan.mainPlace.name,
            address: plan.mainPlace.address,
            managedByClub: true,
          })
          await em.persist(place).flush()
          return place.id
        })
        await ledger.ensure(em, { key: plan.section.key, module: MODULE, entity: 'Section' }, async () => {
          const section = em.create(Section, {
            ...scope,
            name: plan.section.name,
            description: plan.section.publicDescription,
            publicDescription: plan.section.publicDescription,
            publicConditions: plan.section.publicConditions,
            publicContactEmail: plan.club.contactEmail,
            publicContactPhone: plan.club.contactPhone,
          })
          await em.persist(section).flush()
          return section.id
        })
        const lifts = plan.lifts
        if (lifts) {
          await ledger.ensure(em, { key: lifts.switchKey, module: MODULE, entity: 'ClubSettings' }, async () => {
            const settings = await em.findOneOrFail(ClubSettings, { ...scope, deletedAt: null })
            settings.liftsEnabled = true
            settings.updatedAt = new Date()
            await em.flush()
            return settings.id
          })
        }
      },
    },
  ],
}
