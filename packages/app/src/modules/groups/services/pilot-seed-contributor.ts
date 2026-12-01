// `club_core.pilotSeed.groups` (pilot club seed spec PL-D04, PL-D05; #968): the season, the groups and the opponent of a
// pilot club, then the memberships of its children and coaches, written through the module's entities without events
// (the commands need a signed-in coordinator or administrator, and the seed notifies nobody; the role sync the
// membership events would start runs in `people.accounts`). Ids of other modules' records come from the ledger only.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { DictionaryEntry } from '@open-mercato/core/modules/dictionaries/data/entities'
import type { PilotPlanGroup, PilotSeedContributor, PilotSeedScope } from '@/modules/foundation'
import { ExternalTeam, Group, GroupMembership, Season } from '../data/entities'
import { findAgeCategoryDictionary, seedAgeCategoryDictionary } from './age-categories'

const MODULE = 'groups'

/** The entry of the club's age category dictionary whose value or label is `name` (case-insensitive), seeded if empty. */
async function ageCategoryEntryId(
  em: EntityManager,
  container: AwilixContainer,
  scope: PilotSeedScope,
  group: PilotPlanGroup,
): Promise<string> {
  let dictionary = await findAgeCategoryDictionary(em, scope)
  if (!dictionary) {
    await seedAgeCategoryDictionary(container, scope)
    dictionary = await findAgeCategoryDictionary(em, scope)
  }
  const entries = dictionary ? await em.find(DictionaryEntry, { ...scope, dictionary }) : []
  const wanted = group.ageCategory.trim().toLowerCase()
  const entry = entries.find((candidate) =>
    [candidate.value, candidate.label].some((text) => text.toLowerCase() === wanted),
  )
  if (!entry) throw new Error(`[internal] pilot seed, age category not in the club's dictionary: ${group.ageCategory}`)
  return entry.id
}

export const groupsPilotSeedContributor: PilotSeedContributor = {
  module: MODULE,
  async preflight(em, scope) {
    const groups = await em.count(Group, { ...scope, deletedAt: null })
    return groups > 0 ? ['groups_groups'] : []
  },
  steps: [
    {
      name: 'groups.structure',
      async apply(em, { scope, container }, plan, ledger) {
        const seasonId = await ledger.ensure(
          em,
          { key: plan.season.key, module: MODULE, entity: 'Season' },
          async () => {
            const { name, startsOn, endsOn } = plan.season
            const season = em.create(Season, { ...scope, name, startsOn, endsOn })
            await em.persist(season).flush()
            return season.id
          },
          // The season's name is unique in the club: one the club already has is used.
          async () => (await em.findOne(Season, { ...scope, name: plan.season.name, deletedAt: null }))?.id ?? null,
        )
        const sectionId = ledger.requireId(plan.section.key)
        for (const group of plan.groups) {
          await ledger.ensure(em, { key: group.key, module: MODULE, entity: 'Group' }, async () => {
            const record = em.create(Group, {
              ...scope,
              sectionId,
              name: group.name,
              kind: group.kind,
              seasonId,
              ageCategoryEntryId: await ageCategoryEntryId(em, container, scope, group),
              ageFrom: group.ageFrom,
              ageTo: group.ageTo,
            })
            await em.persist(record).flush()
            return record.id
          })
        }
        await ledger.ensure(em, { key: plan.opponent.key, module: MODULE, entity: 'ExternalTeam' }, async () => {
          const team = em.create(ExternalTeam, { ...scope, name: plan.opponent.name })
          await em.persist(team).flush()
          return team.id
        })
      },
    },
    {
      name: 'groups.memberships',
      async apply(em, { scope }, plan, ledger) {
        for (const membership of plan.memberships) {
          await ledger.ensure(em, { key: membership.key, module: MODULE, entity: 'GroupMembership' }, async () => {
            const record = em.create(GroupMembership, {
              ...scope,
              groupId: ledger.requireId(membership.groupKey),
              personId: ledger.requireId(membership.personKey),
              role: membership.role === 'member' ? 'participant' : 'coach',
              validFrom: plan.validFrom,
            })
            await em.persist(record).flush()
            return record.id
          })
        }
      },
    },
  ],
}
