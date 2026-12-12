// `payments.settings.update` (payments spec *Data Models* → `payments_settings`; R07, DD-32; B-20 "Coaches and
// payments"; issue #108; the "Automatic charges and reminders" group since #301, DD-C08/DD-C09; the offered online
// methods of #302, REQ-C14; "Leaving mid-course" of #1492): a partial update of the club's payment settings by the club administrator. `execute`
// creates the row with its defaults on the first update, row-locks it and authorizes inside one write transaction;
// undo writes the previous values back after `authorizeReplay` re-checks the scope.
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { z } from 'zod'
import { authorizeScoped, trustedScopeOf, type AuthorizeScopedSpec } from '@/modules/foundation'
import { PaymentsSettings } from '../data/entities'
import { ensurePaymentsSettingsRow } from '../data/queries'
import { paymentsErrors } from '../api/errors'
import { paymentsSettingsUpdateSchema } from '../data/validators'
import { offeredOnlineMethods, onlineMethodsInvalid } from '../lib/online-payment'
import type { CoachFeeAccess } from '../lib/payments-rules'
import type { CourseLeaveRule } from '../lib/course-leave'
import {
  PAYMENTS_WRITE_KINDS,
  emitPaymentsSideEffects,
  inWriteTransaction,
  paymentsEvents,
  paymentsLog,
  type PaymentsCommandResult,
} from './shared'

export const PAYMENTS_SETTINGS_RESOURCE_KIND = 'payments.settings'

export const paymentsSettingsEvents = paymentsEvents<PaymentsSettings>('settings')

export type PaymentsSettingsSnapshot = {
  id: string
  tenantId: string
  organizationId: string
  coachFeeAccess: CoachFeeAccess
  autoBookBankMatches: boolean
  /** Absent in a snapshot written before migration C (#302). */
  onlineMethods?: string[]
  autoGenerateCharges: boolean
  generationDay: number
  overdueReminders: boolean
  /** Absent in a snapshot written before the course leave rule (#1492). */
  courseLeaveRule?: CourseLeaveRule
}

export type PaymentsSettingsCommandResult = PaymentsCommandResult<PaymentsSettings, PaymentsSettingsSnapshot>

export function paymentsSettingsSnapshot(row: PaymentsSettings): PaymentsSettingsSnapshot {
  return {
    id: row.id,
    tenantId: row.tenantId,
    organizationId: row.organizationId,
    coachFeeAccess: row.coachFeeAccess,
    autoBookBankMatches: row.autoBookBankMatches,
    onlineMethods: [...row.onlineMethods],
    autoGenerateCharges: row.autoGenerateCharges,
    generationDay: row.generationDay,
    overdueReminders: row.overdueReminders,
    courseLeaveRule: row.courseLeaveRule,
  }
}

/** True for the row the first update created with its defaults: nobody could have read a version of it. */
function untouchedSinceCreated(row: { createdAt: Date; updatedAt: Date }): boolean {
  return row.createdAt.getTime() === row.updatedAt.getTime()
}

function settingsSpec<TSchema extends z.ZodType<Record<string, unknown>>>(
  input: TSchema,
  ctx: CommandRuntimeContext,
): AuthorizeScopedSpec<TSchema, PaymentsSettings> {
  const trusted = trustedScopeOf(ctx)
  return {
    input,
    resourceKind: PAYMENTS_SETTINGS_RESOURCE_KIND,
    allowedKinds: PAYMENTS_WRITE_KINDS,
    loadTarget: (_parsed, em, lock) =>
      trusted ? em.findOne(PaymentsSettings, { ...trusted, deletedAt: null }, lock) : Promise.resolve(null),
    acceptsMissingToken: untouchedSinceCreated,
    resolveTarget: (_parsed, entity, scope) => ({
      id: entity?.id ?? scope.organizationId,
      tenantId: entity?.tenantId ?? scope.tenantId,
      organizationId: entity?.organizationId ?? scope.organizationId,
    }),
  }
}

async function authorizeSettingsReplay(ctx: CommandRuntimeContext): Promise<PaymentsSettings> {
  const em = ctx.transactionalEm
  if (!em) throw new Error('[internal] payment settings replay needs the replay transaction')
  const { entity } = await authorizeScoped(settingsSpec(z.object({}).loose(), ctx), {}, ctx, em, { mode: 'replay' })
  if (!entity) throw new Error('[internal] payment settings row missing on replay')
  return entity
}

const updatePaymentsSettingsCommand: CommandHandler<Record<string, unknown>, PaymentsSettingsCommandResult> = {
  id: 'payments.settings.update',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'payments.settings.update', async (em: EntityManager) => {
      const trusted = trustedScopeOf(ctx)
      if (trusted) await ensurePaymentsSettingsRow(em, trusted)
      const authorized = await authorizeScoped(settingsSpec(paymentsSettingsUpdateSchema, ctx), rawInput, ctx, em)
      const row = authorized.entity
      if (!row) throw new Error('[internal] payment settings row missing after ensure')
      const before = paymentsSettingsSnapshot(row)
      const patch = authorized.parsed
      if (patch.onlineMethods && onlineMethodsInvalid(patch.onlineMethods)) {
        await paymentsErrors.throw('online_methods_invalid')
      }
      if (patch.coachFeeAccess !== undefined) row.coachFeeAccess = patch.coachFeeAccess
      if (patch.autoBookBankMatches !== undefined) row.autoBookBankMatches = patch.autoBookBankMatches
      if (patch.onlineMethods !== undefined) row.onlineMethods = offeredOnlineMethods(patch.onlineMethods)
      if (patch.autoGenerateCharges !== undefined) row.autoGenerateCharges = patch.autoGenerateCharges
      if (patch.generationDay !== undefined) row.generationDay = patch.generationDay
      if (patch.overdueReminders !== undefined) row.overdueReminders = patch.overdueReminders
      if (patch.courseLeaveRule !== undefined) row.courseLeaveRule = patch.courseLeaveRule
      row.updatedAt = new Date()
      await em.flush()
      return { entity: row, actingRole: authorized.actingRole, before }
    })
    await emitPaymentsSideEffects(ctx, result.entity, 'updated', paymentsSettingsEvents)
    return result
  },
  buildLog: ({ result }) =>
    paymentsLog({
      result,
      resourceKind: PAYMENTS_SETTINGS_RESOURCE_KIND,
      labelKey: 'payments.audit.settings.update',
      fallback: 'Change the payment settings',
      after: paymentsSettingsSnapshot(result.entity),
    }),
  async authorizeReplay({ ctx }) {
    await authorizeSettingsReplay(ctx)
  },
  async undo({ ctx, logEntry }) {
    const before = logEntry.snapshotBefore as PaymentsSettingsSnapshot | null | undefined
    if (!before?.id) throw new Error('[internal] missing payment settings snapshot for undo')
    const row = await authorizeSettingsReplay(ctx)
    row.coachFeeAccess = before.coachFeeAccess
    row.autoBookBankMatches = before.autoBookBankMatches
    // A snapshot written before migration C has no methods: the row keeps the default it got from the migration.
    if (before.onlineMethods) row.onlineMethods = offeredOnlineMethods(before.onlineMethods)
    // A snapshot written before #301 has no automation fields: those stay as they are.
    if (before.autoGenerateCharges !== undefined) row.autoGenerateCharges = before.autoGenerateCharges
    if (before.generationDay !== undefined) row.generationDay = before.generationDay
    if (before.overdueReminders !== undefined) row.overdueReminders = before.overdueReminders
    if (before.courseLeaveRule !== undefined) row.courseLeaveRule = before.courseLeaveRule
    row.updatedAt = new Date()
    await ctx.transactionalEm?.flush()
    await emitPaymentsSideEffects(ctx, row, 'updated', paymentsSettingsEvents, true)
  },
}

registerCommand(updatePaymentsSettingsCommand)
