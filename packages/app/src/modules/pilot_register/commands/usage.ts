// The usage step of the daily job (operator usage statistics spec *Proposed Solution* 5, *API* → command
// `pilot_register.usage.record_day`; REQ-US01, DD-US04; #1396). A system command run with a job context in one club's
// scope (the club comes from that context only): it asks the registered contributors for yesterday (rolling and event
// metrics) and for the last 7 club days that still miss an event metric, then stores the integers as rows of
// `pilot_register_usage_days` in the operator scope for that club's register row. It runs for every live register
// row, counted or not, on any instance (unmarked not counted clubs are collected and shown in their own tab). Never
// reads the register's other columns beyond the row's id and time zone, never changes the row. Idempotent: an existing
// (pilot, day, metric) is left as it is. Logs in the operator scope with the system actor when it wrote rows.
// Phase 2 (#1397) adds `pilot_register.usage.update_quiet` (below): the quiet flag and its e-mails, run after it.
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { withAtomicFlush } from '@open-mercato/shared/lib/commands/flush'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { addCalendarDays, type CalendarDate } from '@vereino/core'
import { trustedScopeOf } from '@/modules/foundation'
import { recordUsageSchema } from '../data/validators'
import { emitPilotRegisterEvent } from '../events'
import { registerMayAct, type OperatorScope } from '../lib/operator-scope'
import { clubToday } from '../lib/pilot-view'
import { operatorReminderAddress } from '../lib/reminders'
import {
  isQuietOn,
  isQuietWatched,
  quietStep,
  quietThreshold,
  quietWatchStart,
  usageMailAllowed,
  type QuietNotice,
} from '../lib/usage-quiet'
import { findClubPilot, operatorScopeOf } from '../services/register'
import { publishReminder } from '../services/reminders'
import {
  countUsage,
  enqueueQuietNotice,
  insertUsageRows,
  latestStaffSignal,
  quietRowOf,
  usageContributors,
  usagePlan,
} from '../services/usage'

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

// ---------------------------------------------------------------------------------------------------------------------
// Phase 2 (#1397): `pilot_register.usage.update_quiet`, the quiet flag of a watched row and its e-mails

export type UpdateQuietResult = {
  scope: OperatorScope | null
  pilotId: string | null
  skipped: string | null
  quiet: boolean
  quietSince: CalendarDate | null
  /** `start`, `reminder:<n>` or `back`; null without an e-mail due. */
  notice: string | null
  /** The operator's e-mail: enqueued, skipped (address unset), exists (sent before), or not allowed (staging copy). */
  operator: 'enqueued' | 'skipped' | 'exists' | 'not_allowed' | null
  event: 'started' | 'ended' | null
  dispatchIds: string[]
}

function noQuiet(scope: OperatorScope | null, skipped: string, pilotId: string | null = null): UpdateQuietResult {
  return {
    scope,
    pilotId,
    skipped,
    quiet: false,
    quietSince: null,
    notice: null,
    operator: null,
    event: null,
    dispatchIds: [],
  }
}

function noticeLabel(notice: QuietNotice): string {
  return notice.kind === 'reminder' ? `reminder:${String(notice.n)}` : notice.kind
}

/**
 * The quiet rule of one club's register row, after its counts were recorded (spec *Rules* → Gone quiet, Quiet spell,
 * Quiet e-mails; REQ-US07). A system command with a job context in one club's scope: it reads that club's register row
 * and its latest stored staff value in the operator scope, decides the spell's move (`lib/usage-quiet.ts`), stores it
 * on the row and enqueues the due e-mail to `VEREINO_OPERATOR_EMAIL` — only about a counted row where the register acts
 * or about a staging pilot. Idempotent: the state moves once per spell and reminder, and each e-mail is keyed so.
 */
const updateQuietCommand: CommandHandler<Record<string, unknown>, UpdateQuietResult> = {
  id: 'pilot_register.usage.update_quiet',
  async execute(rawInput, ctx) {
    recordUsageSchema.parse(rawInput)
    const scope = await operatorScopeOf(ctx.container)
    if (!scope) return noQuiet(null, 'configuration_missing')
    const club = trustedScopeOf(ctx, { job: true })
    if (!club) throw new Error('[internal] pilot_register.usage.update_quiet runs with a job context of one club')
    const result = await inTransaction(ctx, async (em): Promise<UpdateQuietResult> => {
      const row = await findClubPilot(em, scope, club.organizationId, { lock: true })
      if (!row || row.clubTenantId !== club.tenantId) return noQuiet(scope, 'no_row')
      const today = clubToday(new Date(), row.clubTimeZone)
      const recorded = addCalendarDays(today, -1)
      const quietRow = quietRowOf(row)
      const watched = isQuietWatched(quietRow)
      const threshold = quietThreshold(process.env)
      const staff = watched ? await latestStaffSignal(em, scope, row.id, recorded) : null
      const quiet = watched && isQuietOn(recorded, staff, quietWatchStart(quietRow), threshold)
      const state = { quietSince: row.quietSince ?? null, lastNotice: row.quietLastNotice ?? null }
      const move = quietStep({ watched, quiet, today, state })
      if (!move.changed) {
        return { ...noQuiet(scope, 'unchanged', row.id), quiet, quietSince: state.quietSince }
      }
      // The spell the e-mail belongs to: the new one at its start, the ending one for "back".
      const spell = move.next.quietSince ?? (state.quietSince as CalendarDate)
      let operator: UpdateQuietResult['operator'] = null
      const dispatchIds: string[] = []
      if (move.notice) {
        if (usageMailAllowed(quietRow, registerMayAct(process.env))) {
          const outcome = await enqueueQuietNotice(ctx.container, em, {
            row,
            club,
            notice: move.notice,
            quietSince: spell,
            quietDays: threshold,
            lastStaffSignInDay: staff ? addCalendarDays(staff.day, -staff.daysSince) : null,
            operatorEmail: operatorReminderAddress(process.env),
          })
          operator = outcome.operator
          if (outcome.dispatchId) dispatchIds.push(outcome.dispatchId)
        } else {
          operator = 'not_allowed'
        }
      }
      row.quietSince = move.next.quietSince
      row.quietLastNotice = move.next.lastNotice
      row.updatedAt = new Date()
      return {
        scope,
        pilotId: row.id,
        skipped: null,
        quiet,
        quietSince: spell,
        notice: move.notice ? noticeLabel(move.notice) : null,
        operator,
        event: move.event,
        dispatchIds,
      }
    })
    if (result.pilotId && result.event) {
      await emitPilotRegisterEvent(
        result.event === 'started' ? 'pilot_register.usage.quiet_started' : 'pilot_register.usage.quiet_ended',
        {
          id: result.pilotId,
          tenantId: scope.tenantId,
          organizationId: scope.organizationId,
          clubOrganizationId: club.organizationId,
          day: result.quietSince,
        },
        { persistent: true },
      )
    }
    await publishReminder(ctx.container, club, result.dispatchIds)
    return result
  },
  async buildLog({ result }) {
    if (!result.scope || !result.pilotId || result.skipped) return null
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('pilot_register.history.actions.quiet', 'Quiet state changed'),
      resourceKind: USAGE_RESOURCE_KIND,
      resourceId: result.pilotId,
      tenantId: result.scope.tenantId,
      organizationId: result.scope.organizationId,
      context: {
        action: 'quiet',
        quietSince: result.quietSince,
        event: result.event,
        notice: result.notice,
        operator: result.operator,
      },
    }
  },
}

registerCommand(updateQuietCommand)
