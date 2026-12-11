// The usage step of the daily job (operator usage statistics spec *Proposed Solution* 5, *API* → command
// `pilot_register.usage.record_day`; REQ-US01, DD-US04; #1396). A system command run with a job context in one club's
// scope (the club comes from that context only): it asks the registered contributors for yesterday (rolling and event
// metrics) and for the last 7 club days that still miss an event metric, then stores the integers as rows of
// `pilot_register_usage_days` in the operator scope for that club's register row. It runs for every live register
// row, counted or not, on any instance (unmarked not counted clubs are collected and shown in their own tab). Never
// reads the register's other columns beyond the row's id and time zone, never changes the row. Idempotent: an existing
// (pilot, day, metric) is left as it is. Logs in the operator scope with the system actor when it wrote rows.
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { withAtomicFlush } from '@open-mercato/shared/lib/commands/flush'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import type { CalendarDate } from '@vereino/core'
import { trustedScopeOf } from '@/modules/foundation'
import { recordUsageSchema } from '../data/validators'
import type { OperatorScope } from '../lib/operator-scope'
import { findClubPilot, operatorScopeOf } from '../services/register'
import { countUsage, insertUsageRows, usageContributors, usagePlan } from '../services/usage'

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

async function inTransaction<T>(ctx: CommandRuntimeContext, phase: (em: EntityManager) => Promise<T>): Promise<T> {
  const em = ctx.transactionalEm ?? ctx.container.resolve<EntityManager>('em').fork()
  const box: { value?: T } = {}
  await withAtomicFlush(
    em,
    [
      async () => {
        box.value = await phase(em)
      },
    ],
    { transaction: true, label: 'pilot_register.usage.record_day' },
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
    const written = await inTransaction(ctx, (tx) => insertUsageRows(tx, scope, row.id, counted.days))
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
