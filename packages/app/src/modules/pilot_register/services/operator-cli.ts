// `pilot_register backfill` and `status` (pilot register spec *Proposed Solution* 2, *Rollout*; REQ-PR01, REQ-PR04;
// #993). Shell only. `backfill` lists the clubs through the DD-M07 key (`foundation_club_jobs`, exception 2 of the
// spec) and creates each missing row and the club's daily job (`pilot_register:daily`, #994) in that club's own scope
// (idempotent); `status` counts the register's rows; `lapse-status` (phase 4, #1027) the lapse stages; `usage-status`
// (operator usage statistics, #1397) the usage counts' freshness, the quiet clubs and the last weekly summary.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { addCalendarDays } from '@vereino/core'
import type { DispatchService } from '@/modules/foundation'
import { PilotRecord, PilotUsageDayRecord } from '../data/entities'
import { clubsWithJobState } from '../data/queries'
import { LAPSE_STAGES, deleteClubCommands, isLapseRuleEnabled, type LapseStage } from '../lib/lapse'
import { isProductionInstance } from '../lib/operator-scope'
import { clubToday } from '../lib/pilot-view'
import { isWatched } from '../lib/staging-pilot'
import { summaryWeek, weeklySummaryKey } from '../lib/usage-weekly'
import { PILOT_STATUSES, type PilotStatus } from '../lib/status'
import { addClub } from './club-events'
import { lapseGuardsActive } from './lapse'
import { listPilots, operatorScopeOf } from './register'
import { WEEKLY_SUMMARY_TIME_ZONE } from './usage-weekly'

export type BackfillResult =
  { status: 'configuration_missing' } | { status: 'done'; clubs: number; created: number; existing: number }

export async function backfillRegister(container: AwilixContainer): Promise<BackfillResult> {
  const scope = await operatorScopeOf(container)
  if (!scope) return { status: 'configuration_missing' }
  const clubs = (await clubsWithJobState(container.resolve<EntityManager>('em').fork())).filter(
    (club) => club.tenantId !== scope.tenantId,
  )
  let created = 0
  for (const club of clubs) {
    const result = await addClub(container, club)
    if (result?.created) created += 1
  }
  return { status: 'done', clubs: clubs.length, created, existing: clubs.length - created }
}

export type RegisterStatus =
  | { status: 'configuration_missing' }
  | {
      status: 'ok'
      production: boolean
      rows: number
      counted: number
      byStatus: Record<PilotStatus, number>
      endingIn30Days: { club: string; slug: string | null; endDate: string | null; daysLeft: number | null }[]
      warnings: string[]
    }

export async function registerStatus(container: AwilixContainer, now: Date = new Date()): Promise<RegisterStatus> {
  const scope = await operatorScopeOf(container)
  if (!scope) return { status: 'configuration_missing' }
  const all = await listPilots(container, scope, { counted: 'all', page: 1, pageSize: 100_000 }, now)
  const byStatus = Object.fromEntries(PILOT_STATUSES.map((status) => [status, 0])) as Record<PilotStatus, number>
  for (const view of all.items) byStatus[view.status] += 1
  const counted = all.items.filter((view) => view.counted).length
  const ending = await listPilots(
    container,
    scope,
    { counted: 'true', endingWithinDays: 30, page: 1, pageSize: 100_000 },
    now,
  )
  const production = isProductionInstance(process.env)
  const warnings: string[] = []
  if (production && all.total > 0 && counted === 0) {
    warnings.push(
      'every row is not counted on a production instance: check VEREINO_ENVIRONMENT when the rows were created',
    )
  }
  return {
    status: 'ok',
    production,
    rows: all.total,
    counted,
    byStatus,
    endingIn30Days: ending.items.map((view) => ({
      club: view.clubName,
      slug: view.clubSlug,
      endDate: view.endDate,
      daysLeft: view.daysLeft,
    })),
    warnings,
  }
}

export type LapseStatus =
  | { status: 'configuration_missing' }
  | {
      status: 'ok'
      /** `VEREINO_PILOT_LAPSE_RULE=on`; off = no stage moves and both guards inert (stored stages stay for the record). */
      switchOn: boolean
      /** Whether the guards and the job act on this instance (switch on and production or the runner's allow flag). */
      active: boolean
      byStage: Record<LapseStage, number>
      dueForDeletion: {
        club: string
        slug: string | null
        deletionDate: string | null
        dryRun: string | null
        delete: string | null
      }[]
    }

/**
 * `pilot_register lapse-status` (phase 4, #1027): the switch, the counted rows per lapse stage and the clubs due for
 * deletion with their deletion date and the operator's `delete-club` commands (dry run first). Deletes nothing.
 */
export async function lapseStatus(container: AwilixContainer): Promise<LapseStatus> {
  const scope = await operatorScopeOf(container)
  if (!scope) return { status: 'configuration_missing' }
  const all = await listPilots(container, scope, { counted: 'true', page: 1, pageSize: 100_000 })
  const byStage = Object.fromEntries(LAPSE_STAGES.map((stage) => [stage, 0])) as Record<LapseStage, number>
  for (const view of all.items) if (view.lapseStage) byStage[view.lapseStage] += 1
  return {
    status: 'ok',
    switchOn: isLapseRuleEnabled(process.env),
    active: lapseGuardsActive(process.env),
    byStage,
    dueForDeletion: all.items
      .filter((view) => view.lapseStage === 'due_for_deletion' && !view.clubDeletedAt)
      .map((view) => {
        const commands = deleteClubCommands(view.clubSlug)
        return {
          club: view.clubName,
          slug: view.clubSlug,
          deletionDate: view.deletionDate,
          dryRun: commands?.dryRun ?? null,
          delete: commands?.delete ?? null,
        }
      }),
  }
}

export type UsageStatus =
  | { status: 'configuration_missing' }
  | {
      status: 'ok'
      /** Live counted rows and staging pilots. */
      watched: number
      /** Of them, those with a stored count of their club's yesterday. */
      withYesterday: number
      /** Of them, those in a quiet spell. */
      quiet: number
      /** The latest club day stored for any row. */
      latestDay: string | null
      /** The latest ISO week whose weekly summary was enqueued (of the last 8), or null. */
      lastWeeklySummary: string | null
    }

/**
 * `pilot_register usage-status` (operator usage statistics, #1397): one JSON line — the watched clubs, how many have
 * yesterday's counts, how many are quiet, the latest stored day and the last weekly summary's week. Counts only.
 */
export async function usageStatus(container: AwilixContainer, now: Date = new Date()): Promise<UsageStatus> {
  const scope = await operatorScopeOf(container)
  if (!scope) return { status: 'configuration_missing' }
  const em = container.resolve<EntityManager>('em').fork()
  const pilots = (await em.find(PilotRecord, { ...scope, deletedAt: null }, { fields: PILOT_STATUS_FIELDS })).filter(
    (row) => isWatched(row) && !row.clubDeletedAt,
  )
  const recent = await em.find(
    PilotUsageDayRecord,
    { ...scope, day: { $gte: addCalendarDays(clubToday(now, 'Europe/Warsaw'), -2) } },
    { fields: ['id', 'pilotId', 'day'] },
  )
  const stored = new Set(recent.map((row) => `${row.pilotId}|${dayOf(row.day)}`))
  const latest = await em.findOne(
    PilotUsageDayRecord,
    { ...scope },
    { fields: ['id', 'day'], orderBy: { day: 'desc' } },
  )
  const today = clubToday(now, WEEKLY_SUMMARY_TIME_ZONE)
  const weeks = Array.from({ length: 8 }, (_, index) => summaryWeek(addCalendarDays(today, -7 * index)).isoWeek)
  const dispatch = container.resolve<DispatchService>('foundationDispatch')
  const sent = await dispatch.existingKeys(
    weeks.map((week) => weeklySummaryKey(scope.organizationId, week)),
    scope,
  )
  return {
    status: 'ok',
    watched: pilots.length,
    withYesterday: pilots.filter((row) =>
      stored.has(`${row.id}|${addCalendarDays(clubToday(now, row.clubTimeZone), -1)}`),
    ).length,
    quiet: pilots.filter((row) => row.quietSince).length,
    latestDay: latest ? dayOf(latest.day) : null,
    lastWeeklySummary: weeks.find((week) => sent.has(weeklySummaryKey(scope.organizationId, week))) ?? null,
  }
}

const PILOT_STATUS_FIELDS = [
  'id',
  'counted',
  'stagingPilot',
  'clubDeletedAt',
  'clubTimeZone',
  'quietSince',
] as const satisfies readonly (keyof PilotRecord)[]

function dayOf(value: string | Date): string {
  return typeof value === 'string' ? value.slice(0, 10) : value.toISOString().slice(0, 10)
}
