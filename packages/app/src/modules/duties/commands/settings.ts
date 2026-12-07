// `duties.settings.update` (volunteer duty spec REQ-VD01, VD-D02; #1126): the club administrator switches duties on or
// off and sets the withdrawal cut-off. The row is created on the first update and row-locked; switching off closes
// every future open slot (its active sign-ups `cancelled`) and enqueues the volunteers' notices in the same transaction,
// published after the commit. Without the instance switch `VEREINO_DUTIES` (#1263) switching on answers 409
// `duties_unavailable`; switching off and the cut-off still save. Undo restores the previous values; an undo that turns duties off is cleaned up by the
// daily job (`duties.purge_expired` repeats the reconciliation), and switching on again reopens nothing.
import type { EntityManager } from '@mikro-orm/postgresql'
import { z } from 'zod'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { withAtomicFlush } from '@open-mercato/shared/lib/commands/flush'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import type { ActingRole } from '@vereino/core'
import { authorizeScoped, trustedScopeOf, type AuthorizeScopedSpec } from '@/modules/foundation'
import { dutiesErrors } from '../api/errors'
import { DutySettings } from '../data/entities'
import { settingsUpdateSchema } from '../data/validators'
import { dutiesInstanceEnabled } from '../lib/rules'
import { emitDutiesEvent } from '../events'
import type { DutiesScope } from '../services/directory'
import { enqueueNotices, publishNotices } from '../services/notify'
import { closeWhileDisabled } from '../services/reconcile'
import { SETTINGS_RESOURCE_KIND } from './shared'

type SettingsSnapshot = { id: string; enabled: boolean; withdrawCutoffHours: number }

export type DutiesSettingsResult = {
  scope: DutiesScope
  id: string
  enabled: boolean
  withdrawCutoffHours: number
  updatedAt: string
  before: SettingsSnapshot
  after: SettingsSnapshot
  actingRole: ActingRole
  closedSlots: number
  dispatchIds: string[]
}

/** Creates the club's settings row with its defaults when it is missing (a concurrent insert is a no-op). */
async function ensureSettingsRow(em: EntityManager, scope: DutiesScope): Promise<void> {
  await em.execute(
    'insert into "duties_settings" ("tenant_id", "organization_id", "created_at", "updated_at") values (?, ?, now(), now()) on conflict ("organization_id") do nothing',
    [scope.tenantId, scope.organizationId],
  )
}

function settingsSpec(
  input: z.ZodType<Record<string, unknown>>,
  ctx: CommandRuntimeContext,
): AuthorizeScopedSpec<z.ZodType<Record<string, unknown>>, DutySettings> {
  const trusted = trustedScopeOf(ctx)
  return {
    input,
    resourceKind: SETTINGS_RESOURCE_KIND,
    // Club-wide settings: only the club administrator changes them.
    allowedKinds: ['club_admin'],
    loadTarget: (_parsed, em, lock) =>
      trusted ? em.findOne(DutySettings, { ...trusted, deletedAt: null }, lock) : Promise.resolve(null),
    // The row the first update created with its defaults: nobody could have read a version of it.
    acceptsMissingToken: (row) => row.createdAt.getTime() === row.updatedAt.getTime(),
    expectedUpdatedAt: (parsed) => (typeof parsed.updatedAt === 'string' ? parsed.updatedAt : undefined),
    resolveTarget: (_parsed, entity, scope) => ({
      id: entity?.id ?? scope.organizationId,
      tenantId: entity?.tenantId ?? scope.tenantId,
      organizationId: entity?.organizationId ?? scope.organizationId,
    }),
  }
}

function snapshot(row: DutySettings): SettingsSnapshot {
  return { id: row.id, enabled: row.enabled, withdrawCutoffHours: row.withdrawCutoffHours }
}

const replayInputSchema = z.object({}).loose()

const updateSettingsCommand: CommandHandler<Record<string, unknown>, DutiesSettingsResult> = {
  id: 'duties.settings.update',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const em = ctx.transactionalEm ?? ctx.container.resolve<EntityManager>('em').fork()
    let result: DutiesSettingsResult | null = null
    await withAtomicFlush(
      em,
      [
        async () => {
          const trusted = trustedScopeOf(ctx)
          if (trusted) await ensureSettingsRow(em, trusted)
          const authorized = await authorizeScoped(
            settingsSpec(settingsUpdateSchema as z.ZodType<Record<string, unknown>>, ctx),
            rawInput,
            ctx,
            em,
          )
          const row = authorized.entity
          if (!row) throw new Error('[internal] duties settings row missing after ensure')
          const parsed = authorized.parsed as z.output<typeof settingsUpdateSchema>
          // #1263 (Q-VD04): without the instance switch no club switches duties on; off and the cut-off still save.
          if (parsed.enabled === true && !dutiesInstanceEnabled(process.env)) {
            return dutiesErrors.throw('duties_unavailable')
          }
          const before = snapshot(row)
          const now = new Date()
          if (parsed.enabled !== undefined) row.enabled = parsed.enabled
          if (parsed.withdrawCutoffHours !== undefined) row.withdrawCutoffHours = parsed.withdrawCutoffHours
          row.updatedAt = now
          await em.flush()
          const scope = { tenantId: row.tenantId, organizationId: row.organizationId }
          // REQ-VD01: off closes every future open slot and tells its volunteers (no-op while on).
          const closed = await closeWhileDisabled(em, scope, now)
          await em.flush()
          const dispatchIds = await enqueueNotices(
            ctx.container,
            em,
            scope,
            { userId: ctx.auth?.sub ?? null, actingRole: authorized.actingRole, personId: null },
            closed.notices,
          )
          result = {
            scope,
            id: row.id,
            enabled: row.enabled,
            withdrawCutoffHours: row.withdrawCutoffHours,
            updatedAt: row.updatedAt.toISOString(),
            before,
            after: snapshot(row),
            actingRole: authorized.actingRole,
            closedSlots: closed.slots,
            dispatchIds,
          }
        },
      ],
      { transaction: true, label: 'duties.settings.update' },
    )
    if (!result) throw new Error('[internal] duties settings update produced no result')
    const done = result as DutiesSettingsResult
    await emitDutiesEvent(
      'duties.settings.updated',
      { id: done.id, ...done.scope },
      { persistent: true, ...done.scope },
    )
    await publishNotices(ctx.container, done.scope, done.dispatchIds)
    return done
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('duties.audit.settings.update', 'Change the duties settings'),
      resourceKind: SETTINGS_RESOURCE_KIND,
      resourceId: result.id,
      tenantId: result.scope.tenantId,
      organizationId: result.scope.organizationId,
      snapshotBefore: result.before,
      snapshotAfter: { ...result.after, closedSlots: result.closedSlots },
      context: { actingRole: result.actingRole },
    }
  },
  async authorizeReplay({ ctx }) {
    await authorizeSettingsReplay(ctx)
  },
  async undo({ logEntry, ctx }) {
    const before = logEntry.snapshotBefore as SettingsSnapshot | null | undefined
    if (!before?.id) throw new Error('[internal] missing duties settings snapshot for undo')
    const row = await authorizeSettingsReplay(ctx)
    if (row.id !== before.id) throw new Error('[internal] duties settings snapshot belongs to another row')
    row.enabled = before.enabled
    row.withdrawCutoffHours = before.withdrawCutoffHours
    row.updatedAt = new Date()
    await ctx.transactionalEm?.flush()
    const scope = { tenantId: row.tenantId, organizationId: row.organizationId }
    await emitDutiesEvent('duties.settings.updated', { id: row.id, ...scope }, { persistent: true, ...scope })
  },
}

async function authorizeSettingsReplay(ctx: CommandRuntimeContext): Promise<DutySettings> {
  const em = ctx.transactionalEm
  if (!em) throw new Error('[internal] duties settings replay needs the replay transaction')
  const { entity } = await authorizeScoped(settingsSpec(replayInputSchema, ctx), {}, ctx, em, { mode: 'replay' })
  if (!entity) throw new Error('[internal] duties settings row missing on replay')
  return entity
}

registerCommand(updateSettingsCommand)
