// The usage step of the daily job (operator usage statistics spec *Proposed Solution* 5, *API* → command
// `pilot_register.usage.record_day`; REQ-US01, DD-US04; #1396). A system command run with a job context in one club's
// scope (the club comes from that context only): it asks the registered contributors for yesterday (rolling and event
// metrics) and for the last 7 club days that still miss an event metric, then stores the integers as rows of
// `pilot_register_usage_days` in the operator scope for that club's register row. It runs for every live register
// row, counted or not, on any instance (unmarked not counted clubs are collected and shown in their own tab). Never
// reads the register's other columns beyond the row's id and time zone, never changes the row. Idempotent: an existing
// (pilot, day, metric) is left as it is. Logs in the operator scope with the system actor when it wrote rows.
//
// `pilot_register.usage.backfill` (REQ-US09, *Proposed Solution* 9; #1398): the same kind of system command, run by the
// shell's `pilot_register usage-backfill` once per club of the DD-M07 list with a job context in that club's scope. It
// asks the contributors for the event metrics of the last N club days (1–365) that have no row yet and stores them the
// same way; rolling metrics (sign-ins, accounts) are never backfilled (DD-US06). A second run writes nothing.
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { withAtomicFlush } from '@open-mercato/shared/lib/commands/flush'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import type { CalendarDate } from '@vereino/core'
import { trustedScopeOf } from '@/modules/foundation'
import { backfillUsageSchema, recordUsageSchema } from '../data/validators'
import type { OperatorScope } from '../lib/operator-scope'
import { findClubPilot, operatorScopeOf } from '../services/register'
import { absentEventMetrics } from '../lib/usage-metrics'
import { countUsage, insertUsageRows, usageBackfillPlan, usageContributors, usagePlan } from '../services/usage'

/** The audit resource kind of a club's usage rows (the register row's id is the resource id). */
export const USAGE_RESOURCE_KIND = 'pilot_register.usage'

export type RecordUsageResult = {
  scope: OperatorScope | null
  pilotId: string | null
  skipped: string | null
  /** The club days asked, newest first. */
  days: CalendarDate[]
  written: number
  dropped: string[]
  failed: string[]
}

function emptyResult(scope: OperatorScope | null, skipped: string): RecordUsageResult {
  return { scope, pilotId: null, skipped, days: [], written: 0, dropped: [], failed: [] }
}

async function inTransaction<T>(
  ctx: CommandRuntimeContext,
  label: string,
  phase: (em: EntityManager) => Promise<T>,
): Promise<T> {
  const em = ctx.transactionalEm ?? ctx.container.resolve<EntityManager>('em').fork()
  const box: { value?: T } = {}
  await withAtomicFlush(
    em,
    [
      async () => {
        box.value = await phase(em)
      },
    ],
    { transaction: true, label },
  )
  return box.value as T
}

const recordUsageCommand: CommandHandler<Record<string, unknown>, RecordUsageResult> = {
  id: 'pilot_register.usage.record_day',
  async execute(rawInput, ctx) {
    recordUsageSchema.parse(rawInput)
    const scope = await operatorScopeOf(ctx.container)
    if (!scope) return emptyResult(null, 'configuration_missing')
    const club = trustedScopeOf(ctx, { job: true })
    if (!club) throw new Error('[internal] pilot_register.usage.record_day runs with a job context of one club')
    const em = ctx.container.resolve<EntityManager>('em').fork()
    const row = await findClubPilot(em, scope, club.organizationId)
    if (!row || row.clubTenantId !== club.tenantId || row.clubDeletedAt) return emptyResult(scope, 'no_row')
    const contributors = usageContributors(ctx.container)
    const now = new Date()
    const { plan } = await usagePlan(em, scope, row, [...contributors.keys()], now)
    if (plan.length === 0) return { ...emptyResult(scope, 'nothing_to_count'), pilotId: row.id }
    const counted = await countUsage(ctx.container, club, plan, contributors, row.clubTimeZone, now)
    const written = await inTransaction(ctx, 'pilot_register.usage.record_day', (tx) =>
      insertUsageRows(tx, scope, row.id, counted.days),
    )
    return {
      scope,
      pilotId: row.id,
      skipped: null,
      days: plan.map((entry) => entry.day),
      written,
      dropped: counted.dropped,
      failed: counted.failed,
    }
  },
  async buildLog({ result }) {
    if (!result.scope || !result.pilotId || result.written === 0) return null
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('pilot_register.history.actions.usage', 'Usage counts recorded'),
      resourceKind: USAGE_RESOURCE_KIND,
      resourceId: result.pilotId,
      tenantId: result.scope.tenantId,
      organizationId: result.scope.organizationId,
      context: { action: 'usage', days: result.days, written: result.written, failed: result.failed },
    }
  },
}

registerCommand(recordUsageCommand)

export type BackfillUsageResult = RecordUsageResult & {
  /** The register row's public slug (operator data), for the shell's per-club line. */
  slug: string | null
  /** The event metrics no registered module counts (switched off): absent, never 0. */
  absent: string[]
}

const backfillUsageCommand: CommandHandler<Record<string, unknown>, BackfillUsageResult> = {
  id: 'pilot_register.usage.backfill',
  async execute(rawInput, ctx) {
    const { days } = backfillUsageSchema.parse(rawInput)
    const scope = await operatorScopeOf(ctx.container)
    if (!scope) return { ...emptyResult(null, 'configuration_missing'), slug: null, absent: [] }
    const club = trustedScopeOf(ctx, { job: true })
    if (!club) throw new Error('[internal] pilot_register.usage.backfill runs with a job context of one club')
    const em = ctx.container.resolve<EntityManager>('em').fork()
    const row = await findClubPilot(em, scope, club.organizationId)
    if (!row || row.clubTenantId !== club.tenantId || row.clubDeletedAt) {
      return { ...emptyResult(scope, 'no_row'), slug: null, absent: [] }
    }
    const contributors = usageContributors(ctx.container)
    const modules = [...contributors.keys()]
    const found = { slug: row.clubSlug ?? null, absent: absentEventMetrics(modules) }
    const now = new Date()
    const plan = await usageBackfillPlan(em, scope, row, modules, days, now)
    if (plan.length === 0) return { ...emptyResult(scope, 'nothing_to_count'), pilotId: row.id, ...found }
    const counted = await countUsage(ctx.container, club, plan, contributors, row.clubTimeZone, now)
    const written = await inTransaction(ctx, 'pilot_register.usage.backfill', (tx) =>
      insertUsageRows(tx, scope, row.id, counted.days),
    )
    return {
      scope,
      pilotId: row.id,
      skipped: null,
      days: plan.map((entry) => entry.day),
      written,
      dropped: counted.dropped,
      failed: counted.failed,
      ...found,
    }
  },
  async buildLog({ result }) {
    if (!result.scope || !result.pilotId || result.written === 0) return null
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('pilot_register.history.actions.usage_backfill', 'Usage counts backfilled'),
      resourceKind: USAGE_RESOURCE_KIND,
      resourceId: result.pilotId,
      tenantId: result.scope.tenantId,
      organizationId: result.scope.organizationId,
      context: {
        action: 'usage_backfill',
        from: result.days[result.days.length - 1],
        to: result.days[0],
        written: result.written,
        failed: result.failed,
      },
    }
  },
}

registerCommand(backfillUsageCommand)
