// The usage statistics of the operator (operator usage statistics spec *Proposed Solution* 4–5, 8, *Architecture*;
// DD-US02, DD-US04, REQ-US01, REQ-US03; #1400).
//
// - `runUsageStep`: the last step of the daily club job (`pilot_register:daily`) for one club, on any instance and for
//   every live register row (counted, staging pilot or not counted). For each source module whose optional
//   contributor `pilotRegisterUsage.<module>` is registered it asks, in the club's own scope, for the event metrics of
//   each of the last 7 club days without a row and for the rolling metrics of yesterday; checks every answer
//   (`lib/usage-metrics.ts`) and stores the rows through `pilot_register.usage.record_day` in the operator scope. A
//   contributor that throws costs only its own metrics (`failed`; the job records a problem and the next run catches
//   up); a module that is switched off leaves its metrics absent (`absent`), never 0. It never reads a club table.
// - `listUsage`: `GET /api/pilot_register/usage/clubs`, the register rows and their usage rows of the operator scope.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import {
  USAGE_SOURCES,
  addCalendarDays,
  usageContributorToken,
  type PilotRegisterUsageContributor,
  type UsageSource,
} from '@vereino/core'
import { jobCommandContext } from '@/modules/foundation'
import type { RecordUsageResult } from '../commands/usage'
import { PilotRecord, PilotUsageDayRecord } from '../data/entities'
import type { OperatorScope } from '../lib/operator-scope'
import { clubToday } from '../lib/pilot-view'
import { filterUsageClubs, usageClubView, type UsageList, type UsageListFilter } from '../lib/usage-list'
import {
  USAGE_CATCH_UP_DAYS,
  sanitizeUsageCounts,
  usageCellKey,
  usageDaysToAsk,
  usageRowsOf,
  type UsageRow,
} from '../lib/usage-metrics'
import type { UsageDayRow } from '../lib/usage-periods'
import { findClubPilot, operatorScopeOf, type ClubScope } from './register'
import { dateOnly } from './snapshots'

const logger = createLogger('pilot_register').child({ component: 'usage' })

export type UsageStepResult = {
  done: boolean
  skipped: string | null
  /** Rows stored by this run (0 on a rerun of the same day). */
  written: number
  /** The club days the run asked any module for. */
  days: string[]
  /** Source modules without a registered contributor (their metrics stay absent). */
  absent: UsageSource[]
  /** Source modules whose contributor threw (the job records a problem; the next run catches up). */
  failed: UsageSource[]
}

function emOf(container: AwilixContainer): EntityManager {
  return container.resolve<EntityManager>('em').fork()
}

/** The stored (day, metric) cells of one register row from `from` on. */
async function storedCells(
  em: EntityManager,
  scope: OperatorScope,
  pilotId: string,
  from: string,
): Promise<Set<string>> {
  const rows = await em.find(
    PilotUsageDayRecord,
    { ...scope, pilotId, day: { $gte: from } },
    { fields: ['id', 'day', 'metric'] },
  )
  return new Set(rows.map((row) => usageCellKey(dateOnly(row.day), row.metric)))
}

function skippedStep(skipped: string): UsageStepResult {
  return { done: false, skipped, written: 0, days: [], absent: [], failed: [] }
}

export async function runUsageStep(
  container: AwilixContainer,
  club: ClubScope,
  now: Date = new Date(),
): Promise<UsageStepResult> {
  const scope = await operatorScopeOf(container)
  if (!scope) return skippedStep('configuration_missing')
  const em = emOf(container)
  const row = await findClubPilot(em, scope, club.organizationId)
  if (!row || row.clubTenantId !== club.tenantId) return skippedStep('no_row')
  if (row.clubDeletedAt) return skippedStep('club_deleted')
  const today = clubToday(now, row.clubTimeZone)
  const stored = await storedCells(em, scope, row.id, addCalendarDays(today, -USAGE_CATCH_UP_DAYS))
  const collected: UsageRow[] = []
  const absent: UsageSource[] = []
  const failed: UsageSource[] = []
  const days = new Set<string>()
  for (const source of USAGE_SOURCES) {
    const token = usageContributorToken(source)
    if (!container.hasRegistration(token)) {
      absent.push(source)
      continue
    }
    const asks = usageDaysToAsk(today, source, stored)
    if (asks.length === 0) continue
    try {
      const contributor = container.resolve<PilotRegisterUsageContributor<EntityManager>>(token)
      for (const ask of asks) {
        const raw = await contributor.count(emOf(container), club, {
          day: ask.day,
          timeZone: row.clubTimeZone,
          measuredAt: now,
          rolling: ask.rolling,
        })
        const { counts, dropped } = sanitizeUsageCounts(raw, source, ask.rolling)
        if (dropped.length > 0) logger.warn('Usage contributor answered keys that were dropped', { source, dropped })
        collected.push(...usageRowsOf(ask.day, counts))
        days.add(ask.day)
      }
    } catch (error: unknown) {
      failed.push(source)
      logger.error('Usage contributor failed; its metrics stay absent today', {
        source,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
  let written = 0
  if (collected.length > 0) {
    const { result } = await container
      .resolve<CommandBus>('commandBus')
      .execute<Record<string, unknown>, RecordUsageResult>('pilot_register.usage.record_day', {
        input: { rows: collected },
        ctx: jobCommandContext(container, club),
      })
    written = result.written
  }
  return { done: true, skipped: null, written, days: [...days].sort(), absent, failed }
}

/** Every usage row of the operator scope from `from` on, by register row. */
async function usageRowsByPilot(
  em: EntityManager,
  scope: OperatorScope,
  from: string,
): Promise<Map<string, UsageDayRow[]>> {
  const rows = await em.find(
    PilotUsageDayRecord,
    { ...scope, day: { $gte: from } },
    { fields: ['id', 'pilotId', 'day', 'metric', 'value'] },
  )
  const byPilot = new Map<string, UsageDayRow[]>()
  for (const row of rows) {
    const list = byPilot.get(row.pilotId) ?? []
    list.push({ day: dateOnly(row.day), metric: row.metric, value: row.value })
    byPilot.set(row.pilotId, list)
  }
  return byPilot
}

/** How far back the list reads: the trend's two weeks plus the latest staff sign-in reaching back a while. */
const LIST_WINDOW_DAYS = 60

/** `GET /api/pilot_register/usage/clubs`: one view per live register row, filtered, sorted and paged. */
export async function listUsage(
  container: AwilixContainer,
  scope: OperatorScope,
  filter: UsageListFilter,
  now: Date = new Date(),
): Promise<UsageList> {
  const em = emOf(container)
  const pilots = await findWithDecryption(em, PilotRecord, { ...scope, deletedAt: null }, {}, scope)
  const earliest = addCalendarDays(clubToday(now, 'Europe/Warsaw'), -LIST_WINDOW_DAYS - 1)
  const rows = await usageRowsByPilot(em, scope, earliest)
  const views = pilots.map((pilot) =>
    usageClubView(
      {
        id: pilot.id,
        clubName: pilot.clubName,
        clubSlug: pilot.clubSlug ?? null,
        status: pilot.status,
        counted: pilot.counted,
        stagingPilot: pilot.stagingPilot,
      },
      rows.get(pilot.id) ?? [],
      clubToday(now, pilot.clubTimeZone),
    ),
  )
  return filterUsageClubs(views, filter)
}
