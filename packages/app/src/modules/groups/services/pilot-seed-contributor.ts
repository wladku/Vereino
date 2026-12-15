// `club_core.pilotSeed.groups` (pilot club seed spec PL-D04, PL-D05; #968): the season, the groups and the opponent of a
// pilot club, then the memberships of its children and coaches, written through the module's entities without events
// (the commands need a signed-in coordinator or administrator, and the seed notifies nobody; the role sync the
// membership events would start runs in `people.accounts`). Ids of other modules' records come from the ledger only.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { DictionaryEntry } from '@open-mercato/core/modules/dictionaries/data/entities'
import {
  PILOT_REFRESH_OPPONENT_KEY,
  type PilotPlanGroup,
  type PilotRefreshFacts,
  type PilotSeedContributor,
  type PilotSeedScope,
} from '@/modules/foundation'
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

/**
 * Refresh facts (pilot club refresh spec *Proposed Solution* 3.1, PF-REQ-04; #1608): the club's active groups, oldest
 * first, with their participant memberships (and dates) and the coaches valid on the anchor day, and the oldest live
 * opponent.
 */
async function refreshFacts(em: EntityManager, scope: PilotSeedScope, facts: PilotRefreshFacts): Promise<void> {
  const groups = await em.find(
    Group,
    { ...scope, isActive: true, deletedAt: null },
    { orderBy: { createdAt: 'asc', id: 'asc' } },
  )
  const memberships = groups.length
    ? await em.find(
        GroupMembership,
        { ...scope, groupId: { $in: groups.map((group) => group.id) }, deletedAt: null },
        { orderBy: { validFrom: 'asc', id: 'asc' } },
      )
    : []
  const anchor = facts.anchorDate
  facts.groups = groups.map((group) => {
    const rows = memberships.filter((row) => row.groupId === group.id)
    return {
      id: group.id,
      name: group.name,
      kind: group.kind,
      createdAt: group.createdAt.toISOString(),
      participants: rows
        .filter((row) => row.role === 'participant')
        .map((row) => ({ personId: row.personId, validFrom: row.validFrom, validTo: row.validTo ?? null })),
      coachIds: [
        ...new Set(
          rows
            .filter(
              (row) => row.role !== 'participant' && row.validFrom <= anchor && (!row.validTo || row.validTo >= anchor),
            )
            .map((row) => row.personId),
        ),
      ],
    }
  })
  const opponent = await em.findOne(
    ExternalTeam,
    { ...scope, deletedAt: null },
    { orderBy: { createdAt: 'asc', id: 'asc' } },
  )
  facts.opponentId = opponent?.id ?? null
  facts.opponentName = opponent?.name ?? null
}

export const groupsPilotSeedContributor: PilotSeedContributor = {
  module: MODULE,
  refreshFacts: (ctx, facts) => refreshFacts(ctx.container.resolve<EntityManager>('em').fork(), ctx.scope, facts),
  refreshSteps: [
    {
      // The opponent of the refresh's matches when the club has none (Q-PF04): added once, read by its ledger key.
      name: 'groups.refresh_structure',
      async apply(em, { scope }, plan, ledger) {
        if (plan.opponentId !== null || plan.matches.length === 0) return
        await ledger.ensure(
          em,
          { key: PILOT_REFRESH_OPPONENT_KEY, module: MODULE, entity: 'ExternalTeam' },
          async () => {
            const team = em.create(ExternalTeam, { ...scope, name: plan.opponentName })
            await em.persist(team).flush()
            return team.id
          },
        )
      },
    },
  ],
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
