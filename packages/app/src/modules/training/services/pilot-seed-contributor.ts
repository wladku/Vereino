// `club_core.pilotSeed.training` (pilot club seed spec PL-REQ-09, PL-D04, PL-D05, Q-PL04; #968): the training outlines of
// a pilot club, authored by the test coach. The create command needs a signed-in coach, so the outlines are written here
// through the module's entity without events:
// - `training.outlines` — the series outline of group 1's series and the session outline of group 2's next session
//   (adopted by the one-outline-per-series and per-session indexes when the ledger misses them);
// - `training.outline_copies` — the series outline copied into the series' upcoming planned sessions by the job command
//   `training.outlines.sync_sessions` with their ids, because the generator ran before the series outline existed and
//   the event-driven copy found nothing. A separate step, since the job runs in its own transaction and sees only what
//   the step before committed; the copy rules (one outline per session, an existing one kept) stay the job's.
// Ids of the series and the sessions come from the ledger and the activities facts service, never from its tables.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import {
  jobCommandContext,
  type PilotPlan,
  type PilotPlanOutline,
  type PilotRefreshContext,
  type PilotRefreshFacts,
  type PilotSeedContributor,
  type PilotSeedLedger,
  type PilotSeedScope,
} from '@/modules/foundation'
import { Outline } from '../data/entities'
import { emptyParts, type OutlineParts } from '../lib/outline'
import { upcomingSessions } from './directory'

const MODULE = 'training'
const COPIES_KEY = 'outline:copies:1'

/** The three parts of a planned outline, its exercises in order, without images. */
export function pilotOutlineParts(outline: PilotPlanOutline): OutlineParts {
  const parts: OutlineParts = emptyParts()
  for (const { part, name, minutes, organisation, coachingPoints } of outline.exercises) {
    parts[part].push({ name, minutes, organisation, coachingPoints, image: null })
  }
  return parts
}

/** Writes `outline` for a series (`activityId`) or a session (`occurrenceId`) of the group, authored by the test coach. */
async function writeOutline(
  em: EntityManager,
  scope: PilotSeedScope,
  plan: PilotPlan,
  ledger: PilotSeedLedger,
  outline: PilotPlanOutline,
  target: { activityId: string } | { occurrenceId: string },
): Promise<string> {
  return ledger.ensure(
    em,
    { key: outline.key, module: MODULE, entity: 'Outline' },
    async () => {
      const row = em.create(Outline, {
        ...scope,
        authorPersonId: ledger.requireId('person:test_coach'),
        sectionId: ledger.requireId(plan.section.key),
        groupId: ledger.requireId(outline.groupKey),
        ...target,
        language: 'pl',
        topic: outline.topic,
        goal: outline.goal,
        specificGoals: outline.specificGoals,
        ageCategory: outline.ageCategory,
        durationMinutes: outline.durationMinutes,
        playersCount: null,
        equipment: outline.equipment,
        parts: pilotOutlineParts(outline),
      })
      await em.persist(row).flush()
      return row.id
    },
    // At most one live outline per series and per session: one already there is kept.
    async () => (await em.findOne(Outline, { ...scope, ...target, deletedAt: null }))?.id ?? null,
  )
}

/** The outline fields of a planned outline, authored by `authorPersonId`, for a series or a session of the group. */
function outlineFields(
  scope: PilotSeedScope,
  outline: PilotPlanOutline,
  ids: { authorPersonId: string; sectionId: string; groupId: string },
  target: { activityId: string } | { occurrenceId: string },
) {
  return {
    ...scope,
    ...ids,
    ...target,
    language: 'pl' as const,
    topic: outline.topic,
    goal: outline.goal,
    specificGoals: outline.specificGoals,
    ageCategory: outline.ageCategory,
    durationMinutes: outline.durationMinutes,
    playersCount: null,
    equipment: outline.equipment,
    parts: pilotOutlineParts(outline),
  }
}

/**
 * Refresh facts (pilot club refresh spec *Proposed Solution* 3.1, 4.7; #1608): which of the found sessions and series
 * have a live outline (training's own table; the ids come from the activities facts).
 */
async function refreshFacts(ctx: PilotRefreshContext, facts: PilotRefreshFacts): Promise<void> {
  const em = ctx.container.resolve<EntityManager>('em').fork()
  const sessionIds = facts.sessions.map((session) => session.id).filter((id) => !id.startsWith('planned:'))
  const outlined = sessionIds.length
    ? await em.find(
        Outline,
        { ...ctx.scope, occurrenceId: { $in: sessionIds }, deletedAt: null },
        { fields: ['id', 'occurrenceId'] },
      )
    : []
  const withOutline = new Set(outlined.map((row) => row.occurrenceId))
  for (const session of facts.sessions) session.hasOutline = withOutline.has(session.id)
  const seriesIds = facts.series.map((series) => series.id)
  const seriesOutlines = seriesIds.length
    ? await em.find(
        Outline,
        { ...ctx.scope, activityId: { $in: seriesIds }, deletedAt: null },
        { fields: ['id', 'activityId'] },
      )
    : []
  facts.outlinedSeriesIds = [...new Set(seriesOutlines.map((row) => row.activityId as string))]
}

export const trainingPilotSeedContributor: PilotSeedContributor = {
  module: MODULE,
  refreshFacts,
  refreshSteps: [
    {
      // A session outline by the test coach on group 2's next session that has none.
      name: 'training.refresh_outlines',
      async apply(em, { scope }, plan, ledger) {
        const entry = plan.sessionOutline
        if (!entry) return
        const target = { occurrenceId: entry.occurrenceId }
        await ledger.ensure(
          em,
          { key: entry.key, module: MODULE, entity: 'Outline' },
          async () => {
            const row = em.create(
              Outline,
              outlineFields(
                scope,
                entry.outline,
                { authorPersonId: plan.testCoachId, sectionId: entry.sectionId, groupId: entry.groupId },
                target,
              ),
            )
            await em.persist(row).flush()
            return row.id
          },
          async () => (await em.findOne(Outline, { ...scope, ...target, deletedAt: null }))?.id ?? null,
        )
      },
    },
    {
      // Group 1's series outline copied into its upcoming sessions without one, by the job's own copy rules.
      name: 'training.refresh_outline_copies',
      async apply(em, ctx, plan, ledger) {
        const entry = plan.outlineCopies
        if (!entry) return
        const seriesOutline = await em.findOne(
          Outline,
          { ...ctx.scope, activityId: entry.seriesId, deletedAt: null },
          { fields: ['id'] },
        )
        if (!seriesOutline) return
        await ledger.ensure(em, { key: entry.key, module: MODULE, entity: 'OutlineCopies' }, async () => {
          const sessions = await upcomingSessions(ctx.container, ctx.scope, entry.seriesId, new Date())
          await ctx.container.resolve<CommandBus>('commandBus').execute('training.outlines.sync_sessions', {
            input: { createdIds: sessions.map((session) => session.id), removedIds: [] },
            ctx: jobCommandContext(ctx.container, ctx.scope),
          })
          return seriesOutline.id
        })
      },
    },
  ],
  steps: [
    {
      name: 'training.outlines',
      async apply(em, { scope }, plan, ledger) {
        const { seriesOutline, sessionOutline } = plan.calendar
        await writeOutline(em, scope, plan, ledger, seriesOutline, { activityId: ledger.requireId('series:1') })
        if (sessionOutline) {
          await writeOutline(em, scope, plan, ledger, sessionOutline, {
            occurrenceId: ledger.requireId('session:next:2'),
          })
        }
      },
    },
    {
      name: 'training.outline_copies',
      async apply(em, ctx, plan, ledger) {
        const seriesOutlineId = ledger.requireId(plan.calendar.seriesOutline.key)
        // The job keeps a session's existing outline, so a run that crashed before this ledger row copies nothing twice.
        await ledger.ensure(em, { key: COPIES_KEY, module: MODULE, entity: 'OutlineCopies' }, async () => {
          const sessions = await upcomingSessions(ctx.container, ctx.scope, ledger.requireId('series:1'), new Date())
          await ctx.container.resolve<CommandBus>('commandBus').execute('training.outlines.sync_sessions', {
            input: { createdIds: sessions.map((session) => session.id), removedIds: [] },
            ctx: jobCommandContext(ctx.container, ctx.scope),
          })
          return seriesOutlineId
        })
      },
    },
  ],
}
