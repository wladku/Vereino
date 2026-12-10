// The usage command of the operator usage statistics (operator usage statistics spec *API, Command, and Error
// Contracts* → `pilot_register.usage.record_day`, *Audit*; REQ-US01, REQ-US02; #1400): a system command, run by the
// daily job's usage step with a job context in one club's scope. It stores the counts the step collected as rows of
// `pilot_register_usage_days` in the operator scope for that club's register row only (insert or no-op on the unique
// (`pilot_id`, `day`, `metric`)), and logs in the operator scope with the system actor. Not undoable: the rows are
// immutable. The club comes from the job context, never from input; the rows hold catalogue keys and integers only.
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler } from '@open-mercato/shared/lib/commands'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { trustedScopeOf } from '@/modules/foundation'
import { pilotRegisterErrors } from '../api/errors'
import { recordUsageSchema } from '../data/validators'
import type { OperatorScope } from '../lib/operator-scope'
import { findClubPilot, operatorScopeOf } from '../services/register'

/** The audit resource kind of a club's usage rows (apart from the register row's history). */
export const USAGE_RESOURCE_KIND = 'pilot_register.usage'

export type RecordUsageResult = {
  pilotId: string | null
  scope: OperatorScope
  /** The rows that were new (a row already stored is not written again). */
  written: number
  days: string[]
  skipped?: string
}

const recordUsageCommand: CommandHandler<Record<string, unknown>, RecordUsageResult> = {
  id: 'pilot_register.usage.record_day',
  async execute(rawInput, ctx) {
    const input = recordUsageSchema.parse(rawInput)
    const scope = await operatorScopeOf(ctx.container)
    if (!scope) return pilotRegisterErrors.throw('configuration_missing')
    const club = trustedScopeOf(ctx, { job: true })
    if (!club) throw new Error('[internal] pilot_register.usage.record_day runs with a job context of one club')
    const em = ctx.container.resolve<EntityManager>('em').fork()
    const row = await findClubPilot(em, scope, club.organizationId)
    if (!row || row.clubTenantId !== club.tenantId || row.clubDeletedAt) {
      return { pilotId: null, scope, written: 0, days: [], skipped: 'no_row' }
    }
    const values = input.rows.map(() => '(?, ?, ?, ?, ?, ?, now())').join(', ')
    const params = input.rows.flatMap((usage) => [
      scope.tenantId,
      scope.organizationId,
      row.id,
      usage.day,
      usage.metric,
      usage.value,
    ])
    const inserted = await em.execute<Array<{ id: string }>>(
      `insert into pilot_register_usage_days (tenant_id, organization_id, pilot_id, day, metric, value, created_at)
         values ${values}
       on conflict (pilot_id, day, metric) do nothing
       returning id`,
      params,
    )
    return {
      pilotId: row.id,
      scope,
      written: inserted.length,
      days: [...new Set(input.rows.map((usage) => usage.day))].sort(),
    }
  },
  async buildLog({ result }) {
    if (!result.pilotId || result.written === 0) return null
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('pilot_register.usage.log.recorded', 'Usage counts recorded'),
      resourceKind: USAGE_RESOURCE_KIND,
      resourceId: result.pilotId,
      tenantId: result.scope.tenantId,
      organizationId: result.scope.organizationId,
      context: { action: 'usage', days: result.days, written: result.written },
    }
  },
}

registerCommand(recordUsageCommand)
