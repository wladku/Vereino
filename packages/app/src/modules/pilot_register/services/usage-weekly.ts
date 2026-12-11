// The Monday weekly summary of the operator usage statistics (spec *Proposed Solution* 7, *Rules* → Weekly summary;
// REQ-US13, DD-US12; #1397). A scheduled job of the operator organization, not a club job: `pilot_register
// init-operator-scope` registers `pilot_register:weekly-summary` (Monday 07:00 Europe/Warsaw) for the operator
// organization; the worker trusts its scope only through the scheduled-job scope guard and only when it equals the
// operator scope from the environment. It reads the register rows and the usage rows of the operator scope — no club's
// data, no system scope — folds them with the pure rules of `lib/usage-weekly.ts` and enqueues one e-mail to
// `VEREINO_OPERATOR_EMAIL`, keyed per ISO week. With nothing to list it sends nothing; an unset address is skipped and
// logged.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { addCalendarDays, type ModuleScheduleSpec } from '@vereino/core'
import type { DispatchService } from '@/modules/foundation'
import { PilotRecord, PilotUsageDayRecord } from '../data/entities'
import { USAGE_WEEKLY_TEMPLATE, type UsageWeeklyParams } from '../emails/templates'
import { registerMayAct, type OperatorScope } from '../lib/operator-scope'
import { clubToday } from '../lib/pilot-view'
import { operatorReminderAddress } from '../lib/reminders'
import type { UsageRow } from '../lib/usage-periods'
import { summaryWeek, weeklyLines, weeklySummaryKey } from '../lib/usage-weekly'

const logger = createLogger('pilot_register').child({ component: 'usage-weekly' })

/** The worker `pilot_register:weekly-summary` and its schedule (Monday 07:00 Europe/Warsaw). */
export const WEEKLY_SUMMARY_JOB = { module: 'pilot_register', name: 'weekly-summary' } as const
export const WEEKLY_SUMMARY_SCHEDULE: ModuleScheduleSpec = { cron: '0 7 * * 1', timezone: 'Europe/Warsaw' }
export const WEEKLY_SUMMARY_TIME_ZONE = 'Europe/Warsaw'
/** The summary's language: the operator's (the instance has one operator panel; `init-operator-scope` defaults to pl). */
export const WEEKLY_SUMMARY_LOCALE = 'pl'

const WEEKLY_METRICS = ['signins_7d.any', 'sessions.held', 'sessions.attendance_recorded']

export type WeeklySummaryResult = {
  isoWeek: string
  lines: number
  /** `enqueued`, `exists` (sent before this week), `skipped` (address unset) or `nothing` (no club to list). */
  operator: 'enqueued' | 'exists' | 'skipped' | 'nothing'
  dispatchId: string | null
}

/** Builds and enqueues the summary of the week before `now`'s day, in the operator scope; publishes it after commit. */
export async function sendWeeklySummary(
  container: AwilixContainer,
  scope: OperatorScope,
  now: Date = new Date(),
  env: Readonly<Record<string, string | undefined>> = process.env,
): Promise<WeeklySummaryResult> {
  const em = container.resolve<EntityManager>('em').fork()
  const week = summaryWeek(clubToday(now, WEEKLY_SUMMARY_TIME_ZONE))
  const pilots = await findWithDecryption(em, PilotRecord, { ...scope, deletedAt: null }, {}, scope)
  const usage = await em.find(
    PilotUsageDayRecord,
    { ...scope, day: { $gte: addCalendarDays(week.from, -7), $lte: week.to }, metric: { $in: WEEKLY_METRICS } },
    { fields: ['id', 'pilotId', 'day', 'metric', 'value'] },
  )
  const byPilot = new Map<string, UsageRow[]>()
  for (const row of usage) {
    const day = typeof row.day === 'string' ? row.day.slice(0, 10) : (row.day as Date).toISOString().slice(0, 10)
    byPilot.set(row.pilotId, [...(byPilot.get(row.pilotId) ?? []), { day, metric: row.metric, value: row.value }])
  }
  const lines = weeklyLines(
    pilots.map((pilot) => ({
      id: pilot.id,
      clubName: pilot.clubName,
      counted: pilot.counted,
      stagingPilot: pilot.stagingPilot,
      status: pilot.status,
      clubDeleted: Boolean(pilot.clubDeletedAt),
      quietSince: pilot.quietSince ?? null,
    })),
    byPilot,
    week,
    registerMayAct(env),
  )
  const base = { isoWeek: week.isoWeek, lines: lines.length }
  if (lines.length === 0) return { ...base, operator: 'nothing', dispatchId: null }
  const address = operatorReminderAddress(env)
  if (!address) {
    logger.warn('Usage weekly summary skipped: VEREINO_OPERATOR_EMAIL is not set', { isoWeek: week.isoWeek })
    return { ...base, operator: 'skipped', dispatchId: null }
  }
  const dispatch = container.resolve<DispatchService>('foundationDispatch')
  const params: UsageWeeklyParams = {
    isoWeek: week.isoWeek,
    from: week.from,
    to: week.to,
    lines: lines.map((line) => ({ ...line, group: line.group as UsageWeeklyParams['lines'][number]['group'] })),
  }
  const result = await em.transactional((tx) =>
    dispatch.enqueue(
      tx,
      {
        template: USAGE_WEEKLY_TEMPLATE,
        params,
        addresses: [{ email: address, locale: WEEKLY_SUMMARY_LOCALE }],
        source: { module: 'pilot_register', type: 'pilot_register:usage_weekly', id: scope.organizationId },
        idempotencyKey: weeklySummaryKey(scope.organizationId, week.isoWeek),
        actor: { userId: null, actingRole: 'system' },
      },
      { ...scope, scope: [{ kind: 'system_job' }], em: tx },
    ),
  )
  if (!result.created) return { ...base, operator: 'exists', dispatchId: null }
  try {
    await dispatch.publish(result.dispatchId, scope)
  } catch (error: unknown) {
    logger.warn('Usage weekly summary publish failed; the sweeper republishes it', {
      dispatchId: result.dispatchId,
      error: error instanceof Error ? error.message : String(error),
    })
  }
  return { ...base, operator: 'enqueued', dispatchId: result.dispatchId }
}
