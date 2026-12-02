// The daily `activities:szsp-planning-reminders` job's work for one club (SZSP copy view spec REQ-SZ04, DD-SZ10, Q-SZ03;
// #1020). For a club with a PZPN certification level, on the days of the reminder window (`szspReminderPeriod`: the
// Saturday and Sunday before the next week at green, 8 and 7 days before the next month at the higher levels), every
// team of a school section is checked for sessions of that period that are not cancelled and not marked "planned in
// SZSP". The group's coaches and assistants on the period's first day and the section's coordinators (the club
// administrators when it has none) get one digest per person and period through the foundation dispatch, in the app and
// by e-mail; the key `szsp-plan:{personId}:{periodFrom}` sends it once, so a second run, or a run after every session
// was marked, sends nothing new. A club without a level returns at once. Team names, dates and counts only — no child.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import type { CalendarDate } from '@vereino/core'
import { resolveMembers, type DispatchService } from '@/modules/foundation'
import { SZSP_PLANNING_DUE_TEMPLATE } from '../emails/templates'
import { unstaffedWarningRecipients } from '../lib/substitutions'
import {
  szspPlanningDigests,
  szspPlanningReminderKey,
  szspReminderPeriod,
  type SzspDigestTeam,
  type SzspPlanningTeam,
  type SzspReminderPeriod,
} from '../lib/szsp'
import {
  clubPzpnSchool,
  coachNeededHandlerIds,
  listGroupsInSections,
  rosterOn,
  type ActivitiesScope,
} from './directory'
import { teamSessions } from './pzpn-export'

const FOUNDATION_DISPATCH = 'foundationDispatch'

export type SzspPlanningCounts = {
  /** School teams checked in the reminder window. */
  teams: number
  /** Sessions of the period not marked as planned, over every team. */
  unplanned: number
  /** Digests sent now (or, in a dry run, due and not sent before). */
  reminded: number
  /** Recipients whose digest failed; the next run retries them. */
  failed: number
}

type Options = {
  today: CalendarDate
  dryRun: boolean
  onFailure: (error: unknown) => void
}

/** The school teams of the period with their unplanned sessions and recipients. */
async function planningTeams(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: ActivitiesScope,
  school: { sectionIds: ReadonlySet<string>; timeZone: string },
  period: SzspReminderPeriod,
  today: CalendarDate,
): Promise<SzspPlanningTeam[]> {
  const groups = await listGroupsInSections(ctx.container, scope, [...school.sectionIds], em)
  const teams = groups.filter((group) => group.kind === 'team' && group.isActive)
  const result: SzspPlanningTeam[] = []
  for (const team of teams) {
    const sessions = await teamSessions(em, scope, team.id, period, school.timeZone)
    const unplanned = sessions.filter((row) => row.status !== 'cancelled' && !row.szspPlannedAt).length
    if (unplanned === 0) {
      result.push({ groupId: team.id, name: team.name, unplanned, recipientIds: [] })
      continue
    }
    const [coordinatorIds, roster] = await Promise.all([
      coachNeededHandlerIds(ctx.container, scope, team.sectionId, today, em),
      rosterOn(ctx.container, scope, team.id, period.from, em),
    ])
    result.push({
      groupId: team.id,
      name: team.name,
      unplanned,
      recipientIds: unstaffedWarningRecipients(coordinatorIds, roster),
    })
  }
  return result
}

/** Enqueues one recipient's digest in its own transaction and publishes it; true when a new dispatch went out. */
async function remind(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  personId: string,
  level: NonNullable<Awaited<ReturnType<typeof clubPzpnSchool>>['level']>,
  period: SzspReminderPeriod,
  teams: readonly SzspDigestTeam[],
): Promise<boolean> {
  const container = ctx.container
  const context = { container, ...scope, scope: [{ kind: 'system_job' as const }] }
  const audience = await resolveMembers([{ personId, reason: 'direct' as const }], context)
  const recipients = audience.recipients.filter((recipient) => recipient.channels.length > 0)
  if (recipients.length === 0) return false
  const dispatch = container.resolve<DispatchService>(FOUNDATION_DISPATCH)
  const em = container.resolve<EntityManager>('em').fork()
  const dispatchId = await em.transactional(async (tx) => {
    const enqueued = await dispatch.enqueue(
      tx,
      {
        template: SZSP_PLANNING_DUE_TEMPLATE,
        params: {
          level,
          periodFrom: period.from,
          periodTo: period.to,
          deadlineDay: period.deadlineDay,
          teams: teams.map((team) => ({ groupId: team.groupId, name: team.name, unplanned: team.unplanned })),
        },
        recipients,
        source: { module: 'activities', type: 'activities:group', id: teams[0].groupId },
        idempotencyKey: szspPlanningReminderKey(personId, period.from),
        actor: { userId: null, actingRole: 'system' },
      },
      { ...context, em: tx },
    )
    return enqueued.created ? enqueued.dispatchId : null
  })
  if (!dispatchId) return false
  await dispatch.publish(dispatchId, scope)
  return true
}

/** Runs the planning reminders of one club on `today`; with `dryRun` only counts. */
export async function runSzspPlanningReminders(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  options: Options,
): Promise<SzspPlanningCounts> {
  const counts: SzspPlanningCounts = { teams: 0, unplanned: 0, reminded: 0, failed: 0 }
  const em = ctx.container.resolve<EntityManager>('em').fork()
  const school = await clubPzpnSchool(ctx.container, scope, em)
  const level = school.level
  if (level === null || school.sectionIds.size === 0) return counts
  const period = szspReminderPeriod(level, options.today)
  if (!period) return counts
  const teams = await planningTeams(ctx, em, scope, school, period, options.today)
  counts.teams = teams.length
  counts.unplanned = teams.reduce((sum, team) => sum + team.unplanned, 0)
  const digests = szspPlanningDigests(teams)
  if (digests.size === 0) return counts
  const dispatch = ctx.container.resolve<DispatchService>(FOUNDATION_DISPATCH)
  const used = await dispatch.existingKeys(
    [...digests.keys()].map((personId) => szspPlanningReminderKey(personId, period.from)),
    scope,
  )
  for (const [personId, list] of digests) {
    if (used.has(szspPlanningReminderKey(personId, period.from))) continue
    try {
      const sent = options.dryRun ? true : await remind(ctx, scope, personId, level, period, list)
      if (sent) counts.reminded += 1
    } catch (error: unknown) {
      counts.failed += 1
      options.onFailure(error)
    }
  }
  return counts
}
