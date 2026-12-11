// Usage statistics of the operator (operator usage statistics spec *Proposed Solution* 4, 5, 8; DD-US02, DD-US03,
// REQ-US01, REQ-US03; #1396). Two sides, both through the register's operator scope (`VEREINO_OPERATOR_*`):
//
// - the counting side, run by the daily job's last step in one club's scope: each source module's optional DI
//   contributor `pilotRegisterUsage.<module>` counts its own records in that club's scope and returns integers only;
//   `pilot_register` never queries another module's table. What comes back is validated (`lib/usage-metrics.ts`) and
//   stored as rows of `pilot_register_usage_days` in the operator scope, keyed by the club's register row (insert or
//   no-op on the unique key);
// - the reading side, for the operator routes: the register rows and their recent usage rows, folded by the pure list
//   rules (`lib/usage-list.ts`).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import {
  USAGE_CONTRIBUTOR_MODULES,
  addCalendarDays,
  pilotRegisterUsageToken,
  type CalendarDate,
  type PilotRegisterUsageContributor,
  type UsageContributorModule,
  type UsageMetricKey,
} from '@vereino/core'
import type { DispatchService } from '@/modules/foundation'
import { PilotRecord, PilotUsageDayRecord } from '../data/entities'
import {
  USAGE_QUIET_BACK_TEMPLATE,
  USAGE_QUIET_REMINDER_TEMPLATE,
  USAGE_QUIET_STARTED_TEMPLATE,
  type UsageQuietParams,
} from '../emails/templates'
import type { OperatorScope } from '../lib/operator-scope'
import { usageGroup, type UsageGroup } from '../lib/staging-pilot'
import type { PilotStatus } from '../lib/status'
import { usagePeriods, usageRange, usageSeries, type SeriesPoint, type UsageGranularity } from '../lib/usage-detail'
import { summarizeGroups, summaryPeriod, type SummaryGroup, type SummaryPeriodKind } from '../lib/usage-summary'
import { clubToday } from '../lib/pilot-view'
import { filterUsageList, usageListItem, type UsageList, type UsageListFilter } from '../lib/usage-list'
import {
  USAGE_CATCH_UP_DAYS,
  clubDayBounds,
  sanitizeUsageCounts,
  storedKey,
  usageRunDays,
  type UsageRunDay,
} from '../lib/usage-metrics'
import type { UsageRow } from '../lib/usage-periods'
import { quietNoticeKey, type QuietNotice, type QuietRow, type StaffSignal } from '../lib/usage-quiet'
import { findPilot, type ClubScope } from './register'
import { pilotSnapshots } from './snapshots'

const logger = createLogger('pilot_register').child({ component: 'usage' })

type Contributor = PilotRegisterUsageContributor<EntityManager>

function emOf(container: AwilixContainer): EntityManager {
  return container.resolve<EntityManager>('em').fork()
}

/** The registered contributors, in catalogue order; a source switched off has none (its metrics stay absent). */
export function usageContributors(container: AwilixContainer): Map<UsageContributorModule, Contributor> {
  const found = new Map<UsageContributorModule, Contributor>()
  for (const source of USAGE_CONTRIBUTOR_MODULES) {
    const token = pilotRegisterUsageToken(source)
    if (container.hasRegistration(token)) found.set(source, container.resolve<Contributor>(token))
  }
  return found
}

/** The stored `day|metric` keys of one register row between two club days (inclusive). */
export async function storedUsageKeys(
  em: EntityManager,
  scope: OperatorScope,
  pilotId: string,
  from: CalendarDate,
  to: CalendarDate,
): Promise<Set<string>> {
  const rows = await em.find(
    PilotUsageDayRecord,
    { ...scope, pilotId, day: { $gte: from, $lte: to } },
    { fields: ['id', 'day', 'metric'] },
  )
  return new Set(rows.map((row) => storedKey(dateOnly(row.day), row.metric)))
}

/** A `date` column as `YYYY-MM-DD` (the driver may hand a `Date` or a string). */
function dateOnly(value: string | Date): CalendarDate {
  return typeof value === 'string' ? value.slice(0, 10) : value.toISOString().slice(0, 10)
}

export type UsageDayValues = { day: CalendarDate; values: Array<[UsageMetricKey, number]> }

/** Inserts the counts of one register row in the operator scope; an existing (pilot, day, metric) is left as it is. */
export async function insertUsageRows(
  em: EntityManager,
  scope: OperatorScope,
  pilotId: string,
  days: readonly UsageDayValues[],
): Promise<number> {
  const rows = days.flatMap(({ day, values }) => values.map(([metric, value]) => ({ day, metric, value })))
  if (rows.length === 0) return 0
  const params = rows.flatMap((row) => [scope.tenantId, scope.organizationId, pilotId, row.day, row.metric, row.value])
  const inserted = await em.execute<Array<{ id: string }>>(
    `insert into "pilot_register_usage_days" ("tenant_id", "organization_id", "pilot_id", "day", "metric", "value", "created_at")
     values ${rows.map(() => '(?, ?, ?, ?, ?, ?, now())').join(', ')}
     on conflict ("pilot_id", "day", "metric") do nothing
     returning "id"`,
    params,
  )
  return inserted.length
}

export type UsageCountOutcome = {
  days: UsageDayValues[]
  /** `<day>:<module>:<key>` of every value a contributor returned that is not its own non-negative integer. */
  dropped: string[]
  /** `<day>:<module>` of every contributor call that threw (its metrics stay absent that day; the next run retries). */
  failed: string[]
}

/**
 * Asks the contributors for the planned days, in the club's own scope (`club` comes from the job, never a request).
 * A contributor that throws costs only its own metrics of that day.
 */
export async function countUsage(
  container: AwilixContainer,
  club: ClubScope,
  plan: readonly UsageRunDay[],
  contributors: ReadonlyMap<UsageContributorModule, Contributor>,
  timeZone: string,
  runAt: Date,
): Promise<UsageCountOutcome> {
  const outcome: UsageCountOutcome = { days: [], dropped: [], failed: [] }
  for (const planned of plan) {
    const request = {
      day: planned.day,
      timeZone,
      ...clubDayBounds(planned.day, timeZone),
      runAt,
      rolling: planned.rolling,
    }
    const values: Array<[UsageMetricKey, number]> = []
    for (const source of planned.modules) {
      const contributor = contributors.get(source)
      if (!contributor) continue
      try {
        const raw = await contributor.count(emOf(container), { ...club }, request)
        const sanitized = sanitizeUsageCounts(raw, source, planned.rolling)
        values.push(...sanitized.values)
        outcome.dropped.push(...sanitized.dropped.map((key) => `${planned.day}:${source}:${key}`))
      } catch (error: unknown) {
        outcome.failed.push(`${planned.day}:${source}`)
        logger.warn('Usage contributor failed', { source, day: planned.day, error: String(error) })
      }
    }
    outcome.days.push({ day: planned.day, values })
  }
  if (outcome.dropped.length > 0) logger.warn('Usage values dropped', { dropped: outcome.dropped })
  return outcome
}

/** The plan of a run on the club's today for one register row: which days and modules to ask. */
export async function usagePlan(
  em: EntityManager,
  scope: OperatorScope,
  row: PilotRecord,
  modules: readonly UsageContributorModule[],
  now: Date,
): Promise<{ today: CalendarDate; plan: UsageRunDay[] }> {
  const today = clubToday(now, row.clubTimeZone)
  const stored = await storedUsageKeys(em, scope, row.id, addCalendarDays(today, -USAGE_CATCH_UP_DAYS), today)
  return { today, plan: usageRunDays(today, modules, stored) }
}

/** How many club days back the list reads (the 7-day values, the trend against 7 days earlier, a late row). */
export const USAGE_LIST_WINDOW_DAYS = 60

/** The usage metrics the list reads. */
const LIST_METRICS = ['signins_7d.any', 'staff_days_since_signin', 'sessions.held', 'sessions.attendance_recorded']

/** `GET /api/pilot_register/usage/clubs`: every register row with its recent usage, filtered and paged in memory. */
export async function listUsage(
  container: AwilixContainer,
  scope: OperatorScope,
  filter: UsageListFilter,
  now: Date = new Date(),
): Promise<UsageList> {
  const em = emOf(container)
  const pilots = await findWithDecryption(em, PilotRecord, { ...scope, deletedAt: null }, {}, scope)
  const since = addCalendarDays(clubToday(now, 'Europe/Warsaw'), -USAGE_LIST_WINDOW_DAYS)
  const usage = await em.find(
    PilotUsageDayRecord,
    { ...scope, day: { $gte: since }, metric: { $in: LIST_METRICS } },
    { fields: ['id', 'pilotId', 'day', 'metric', 'value'] },
  )
  const byPilot = new Map<string, UsageRow[]>()
  for (const row of usage) {
    const list = byPilot.get(row.pilotId) ?? []
    list.push({ day: dateOnly(row.day), metric: row.metric, value: row.value })
    byPilot.set(row.pilotId, list)
  }
  const items = pilots.map((pilot) =>
    usageListItem(
      {
        id: pilot.id,
        clubName: pilot.clubName,
        clubSlug: pilot.clubSlug ?? null,
        status: pilot.status,
        counted: pilot.counted,
        stagingPilot: pilot.stagingPilot,
        clubDeleted: Boolean(pilot.clubDeletedAt),
        quietSince: pilot.quietSince ?? null,
      },
      byPilot.get(pilot.id) ?? [],
    ),
  )
  return filterUsageList(items, filter)
}

// ---------------------------------------------------------------------------------------------------------------------
// Phase 2 (#1397): the quiet state of a watched row and its e-mails

/** The latest stored `staff_days_since_signin` of a register row up to `upTo` (inclusive), or null. */
export async function latestStaffSignal(
  em: EntityManager,
  scope: OperatorScope,
  pilotId: string,
  upTo: CalendarDate,
): Promise<StaffSignal | null> {
  const row = await em.findOne(
    PilotUsageDayRecord,
    { ...scope, pilotId, metric: 'staff_days_since_signin', day: { $lte: upTo } },
    { fields: ['id', 'day', 'value'], orderBy: { day: 'desc' } },
  )
  return row ? { day: dateOnly(row.day), daysSince: row.value } : null
}

/** The register row's fields the quiet rule reads. */
export function quietRowOf(row: PilotRecord): QuietRow {
  return {
    counted: row.counted,
    stagingPilot: row.stagingPilot,
    status: row.status,
    startDate: row.startDate ?? null,
    stagingPilotSince: row.stagingPilotSince ?? null,
    clubDeleted: Boolean(row.clubDeletedAt),
  }
}

const QUIET_TEMPLATES: Record<QuietNotice['kind'], string> = {
  start: USAGE_QUIET_STARTED_TEMPLATE,
  reminder: USAGE_QUIET_REMINDER_TEMPLATE,
  back: USAGE_QUIET_BACK_TEMPLATE,
}

export type QuietNoticeRequest = {
  row: PilotRecord
  club: ClubScope
  notice: QuietNotice
  quietSince: CalendarDate
  quietDays: number
  lastStaffSignInDay: CalendarDate | null
  operatorEmail: string | null
}

export type QuietNoticeOutcome = { dispatchId: string | null; operator: 'enqueued' | 'skipped' | 'exists' }

/**
 * Enqueues one quiet e-mail to `VEREINO_OPERATOR_EMAIL` with the transaction's `em`, through the foundation dispatch in
 * the club's own scope (as the register's other operator e-mails), in the club's language; keyed per spell and reminder
 * number, so a rerun sends nothing twice. Unset address: skipped and logged.
 */
export async function enqueueQuietNotice(
  container: AwilixContainer,
  em: EntityManager,
  request: QuietNoticeRequest,
): Promise<QuietNoticeOutcome> {
  const { row, notice } = request
  if (!request.operatorEmail) {
    logger.warn('Usage quiet e-mail skipped: VEREINO_OPERATOR_EMAIL is not set', {
      pilotId: row.id,
      notice: notice.kind,
    })
    return { dispatchId: null, operator: 'skipped' }
  }
  const dispatch = container.resolve<DispatchService>('foundationDispatch')
  const params: UsageQuietParams = {
    pilotId: row.id,
    clubName: row.clubName,
    clubSlug: row.clubSlug ?? null,
    group: usageGroup(row) as UsageQuietParams['group'],
    quietSince: request.quietSince,
    reminder: notice.kind === 'reminder' ? notice.n : null,
    lastStaffSignInDay: request.lastStaffSignInDay,
    quietDays: request.quietDays,
  }
  const result = await dispatch.enqueue(
    em,
    {
      template: QUIET_TEMPLATES[notice.kind],
      params,
      addresses: [{ email: request.operatorEmail, locale: row.clubLocale }],
      source: { module: 'pilot_register', type: 'pilot_register:pilot', id: row.id },
      idempotencyKey: quietNoticeKey(row.clubOrganizationId, request.quietSince, notice),
      actor: { userId: null, actingRole: 'system' },
    },
    { ...request.club, scope: [{ kind: 'system_job' }], em },
  )
  return result.created
    ? { dispatchId: result.dispatchId, operator: 'enqueued' }
    : { dispatchId: null, operator: 'exists' }
}

// ---------------------------------------------------------------------------------------------------------------------
// Phase 2 (#1397): the comparison by group and the club detail

const SUMMARY_METRICS = [
  'signins_7d.any',
  'sessions.held',
  'sessions.attendance_recorded',
  'payments.recorded',
  'messages.staff',
  'messages.family',
]

type StoredUsageRow = Pick<PilotUsageDayRecord, 'pilotId' | 'day' | 'metric' | 'value'>

function groupRows(rows: readonly StoredUsageRow[]): Map<string, UsageRow[]> {
  const byPilot = new Map<string, UsageRow[]>()
  for (const row of rows) {
    const list = byPilot.get(row.pilotId) ?? []
    list.push({ day: dateOnly(row.day), metric: row.metric, value: row.value })
    byPilot.set(row.pilotId, list)
  }
  return byPilot
}

export type UsageSummary = {
  period: { kind: SummaryPeriodKind; from: CalendarDate; to: CalendarDate }
  groups: SummaryGroup[]
}

/** `GET /api/pilot_register/usage/summary`: the watched clubs per group with the medians over the period. */
export async function usageSummary(
  container: AwilixContainer,
  scope: OperatorScope,
  kind: SummaryPeriodKind,
  month: string | undefined,
  now: Date = new Date(),
): Promise<UsageSummary> {
  const em = emOf(container)
  const period = summaryPeriod(kind, clubToday(now, 'Europe/Warsaw'), month)
  const pilots = await em.find(
    PilotRecord,
    { ...scope, deletedAt: null },
    { fields: ['id', 'counted', 'stagingPilot', 'status'] },
  )
  const usage = await em.find(
    PilotUsageDayRecord,
    { ...scope, day: { $gte: period.from, $lte: period.to }, metric: { $in: SUMMARY_METRICS } },
    { fields: ['id', 'pilotId', 'day', 'metric', 'value'] },
  )
  return {
    period: { kind, ...period },
    groups: summarizeGroups(
      pilots.map((pilot) => ({
        id: pilot.id,
        counted: pilot.counted,
        stagingPilot: pilot.stagingPilot,
        status: pilot.status,
      })),
      groupRows(usage),
      period,
    ),
  }
}

export type UsageDetail = {
  pilot: {
    id: string
    clubName: string
    clubSlug: string | null
    status: PilotStatus
    counted: boolean
    stagingPilot: boolean
    stagingPilotSince: CalendarDate | null
    group: UsageGroup
    startDate: CalendarDate | null
    endDate: CalendarDate | null
    agreedTierLabel: string | null
    clubDeleted: boolean
    quietSince: CalendarDate | null
  }
  lastStaffSignInDay: CalendarDate | null
  latestDay: CalendarDate | null
  from: CalendarDate
  to: CalendarDate
  granularity: UsageGranularity
  periods: CalendarDate[]
  series: Record<UsageMetricKey, SeriesPoint[]>
  /** The register's monthly counts of active players in the range (first day of the month), oldest first. */
  activePlayers: Array<{ month: CalendarDate; value: number; tierLabel: string | null }>
}

/**
 * `GET /api/pilot_register/usage/clubs/{id}`: one register row of the operator scope with its usage series over the
 * range. null for an unknown row; `too_long` above 400 days; `invalid` for a range that ends before it starts.
 */
export async function usageDetail(
  container: AwilixContainer,
  scope: OperatorScope,
  id: string,
  query: { from?: CalendarDate; to?: CalendarDate; granularity: UsageGranularity },
  now: Date = new Date(),
): Promise<UsageDetail | 'too_long' | 'invalid' | null> {
  const em = emOf(container)
  const row = await findPilot(em, scope, id)
  if (!row) return null
  const today = clubToday(now, row.clubTimeZone)
  const range = usageRange(today, query.from, query.to)
  if (!range.ok) return range.reason
  const usage = await em.find(
    PilotUsageDayRecord,
    { ...scope, pilotId: row.id, day: { $gte: range.range.from, $lte: range.range.to } },
    { fields: ['id', 'pilotId', 'day', 'metric', 'value'] },
  )
  const rows = groupRows(usage).get(row.id) ?? []
  const periods = usagePeriods(range.range, query.granularity)
  const staff = await latestStaffSignal(em, scope, row.id, today)
  const latest = await em.findOne(
    PilotUsageDayRecord,
    { ...scope, pilotId: row.id },
    { fields: ['id', 'day'], orderBy: { day: 'desc' } },
  )
  const firstMonth = `${range.range.from.slice(0, 7)}-01`
  const snapshots = (await pilotSnapshots(container, scope, row.id))
    .filter((snapshot) => snapshot.month >= firstMonth && snapshot.month <= range.range.to)
    .reverse()
  return {
    pilot: {
      id: row.id,
      clubName: row.clubName,
      clubSlug: row.clubSlug ?? null,
      status: row.status,
      counted: row.counted,
      stagingPilot: row.stagingPilot,
      stagingPilotSince: row.stagingPilotSince ?? null,
      group: usageGroup(row),
      startDate: row.startDate ?? null,
      endDate: row.endDate ?? null,
      agreedTierLabel: row.agreedTierLabel ?? null,
      clubDeleted: Boolean(row.clubDeletedAt),
      quietSince: row.quietSince ?? null,
    },
    lastStaffSignInDay: staff ? addCalendarDays(staff.day, -staff.daysSince) : null,
    latestDay: latest ? dateOnly(latest.day) : null,
    from: range.range.from,
    to: range.range.to,
    granularity: query.granularity,
    periods: periods.map((period) => period.label),
    series: usageSeries(rows, periods),
    activePlayers: snapshots.map((snapshot) => ({
      month: snapshot.month,
      value: snapshot.activePlayers,
      tierLabel: snapshot.tierLabel,
    })),
  }
}
