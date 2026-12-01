// Commands of the size tiers (pilot register spec *API* → `/api/pilot_register/tiers`, REQ-PR07; #994): the operator
// adds, changes and deletes a tier (a label and the smallest count it starts at; no price). Each checks the session is
// of the operator tenant, writes only the operator scope and logs there; a label or threshold another live tier
// already has answers 409 `tier_duplicate`; a change or deletion sends the tier's `updatedAt` (409 `version_conflict`).
// A changed threshold rewrites no stored snapshot. Undoable.
import { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { pilotRegisterErrors } from '../api/errors'
import { PilotTierRecord } from '../data/entities'
import { tierCreateSchema, tierDeleteSchema, tierUpdateSchema } from '../data/validators'
import type { OperatorScope } from '../lib/operator-scope'
import { tierConflict } from '../lib/tiers'
import { liveTiers } from '../services/snapshots'
import { inTransaction, operatorSession } from './pilots'

/** The audit resource kind of a tier. */
export const TIER_RESOURCE_KIND = 'pilot_register.tier'

type TierAction = 'create' | 'update' | 'delete'

export type TierSnapshot = { id: string; label: string; minActivePlayers: number; deletedAt: string | null }

export type TierCommandResult = {
  tier: PilotTierRecord
  before: TierSnapshot | null
  action: TierAction
  scope: OperatorScope
}

function tierSnapshot(tier: PilotTierRecord): TierSnapshot {
  return {
    id: tier.id,
    label: tier.label,
    minActivePlayers: tier.minActivePlayers,
    deletedAt: tier.deletedAt ? tier.deletedAt.toISOString() : null,
  }
}

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const record = error as { code?: unknown; name?: unknown }
  return record.code === '23505' || record.name === 'UniqueConstraintViolationException'
}

/** Runs a tier write; a unique-index race (two operators adding the same tier) answers 409 `tier_duplicate`. */
async function tierTransaction<T>(ctx: CommandRuntimeContext, label: string, phase: (em: EntityManager) => Promise<T>) {
  try {
    return await inTransaction(ctx, label, phase)
  } catch (error: unknown) {
    if (isUniqueViolation(error)) return pilotRegisterErrors.throw('tier_duplicate')
    throw error
  }
}

/** 409 `tier_duplicate` when another live tier has the label or the threshold. */
async function assertUnique(
  em: EntityManager,
  scope: OperatorScope,
  candidate: { id?: string; label: string; minActivePlayers: number },
): Promise<void> {
  if (tierConflict(candidate, await liveTiers(em, scope))) await pilotRegisterErrors.throw('tier_duplicate')
}

async function lockedTier(em: EntityManager, scope: OperatorScope, id: string): Promise<PilotTierRecord> {
  const tier = await em.findOne(
    PilotTierRecord,
    { ...scope, id, deletedAt: null },
    { lockMode: LockMode.PESSIMISTIC_WRITE },
  )
  if (!tier) return pilotRegisterErrors.throw('tier_not_found')
  return tier
}

function sameVersion(tier: PilotTierRecord, updatedAt: string): boolean {
  const sent = new Date(updatedAt)
  return !Number.isNaN(sent.getTime()) && sent.getTime() === tier.updatedAt.getTime()
}

const ACTION_LABELS: Record<TierAction, string> = {
  create: 'Size tier added',
  update: 'Size tier changed',
  delete: 'Size tier deleted',
}

async function tierLog({ result }: { result: TierCommandResult }) {
  const { translate } = await resolveTranslations()
  return {
    actionLabel: translate(`pilot_register.tiers.history.${result.action}`, ACTION_LABELS[result.action]),
    resourceKind: TIER_RESOURCE_KIND,
    resourceId: result.tier.id,
    tenantId: result.scope.tenantId,
    organizationId: result.scope.organizationId,
    snapshotBefore: result.before,
    snapshotAfter: tierSnapshot(result.tier),
    context: { action: result.action },
  }
}

/** The tier of an undo, re-read in the operator scope inside the replay transaction (deleted ones included). */
async function replayTier(ctx: CommandRuntimeContext, id: string | null | undefined): Promise<PilotTierRecord> {
  const scope = await operatorSession(ctx)
  const em = ctx.transactionalEm
  if (!em || !id) throw new Error('[internal] pilot_register tier undo needs the replay transaction and the tier id')
  const tier = await em.findOne(PilotTierRecord, { ...scope, id }, { lockMode: LockMode.PESSIMISTIC_WRITE })
  if (!tier) return pilotRegisterErrors.throw('tier_not_found')
  return tier
}

const undoable = {
  isUndoable: true,
  atomicReplay: true,
  buildLog: tierLog,
  async authorizeReplay({ ctx, logEntry }: { ctx: CommandRuntimeContext; logEntry: { resourceId?: string | null } }) {
    await replayTier(ctx, logEntry.resourceId)
  },
}

const createTierCommand: CommandHandler<Record<string, unknown>, TierCommandResult> = {
  id: 'pilot_register.tiers.create',
  ...undoable,
  async execute(rawInput, ctx) {
    const input = tierCreateSchema.parse(rawInput)
    const scope = await operatorSession(ctx)
    return tierTransaction(ctx, 'pilot_register.tiers.create', async (em) => {
      await assertUnique(em, scope, input)
      const tier = em.create(PilotTierRecord, {
        tenantId: scope.tenantId,
        organizationId: scope.organizationId,
        label: input.label,
        minActivePlayers: input.minActivePlayers,
      })
      em.persist(tier)
      return { tier, before: null, action: 'create' as const, scope }
    })
  },
  async undo({ ctx, logEntry }) {
    const tier = await replayTier(ctx, logEntry.resourceId)
    tier.deletedAt = new Date()
    tier.updatedAt = new Date()
    await ctx.transactionalEm?.flush()
  },
}

const updateTierCommand: CommandHandler<Record<string, unknown>, TierCommandResult> = {
  id: 'pilot_register.tiers.update',
  ...undoable,
  async execute(rawInput, ctx) {
    const input = tierUpdateSchema.parse(rawInput)
    const scope = await operatorSession(ctx)
    return tierTransaction(ctx, 'pilot_register.tiers.update', async (em) => {
      const tier = await lockedTier(em, scope, input.id)
      if (!sameVersion(tier, input.updatedAt)) await pilotRegisterErrors.throw('version_conflict')
      const before = tierSnapshot(tier)
      const next = {
        id: tier.id,
        label: input.label ?? tier.label,
        minActivePlayers: input.minActivePlayers ?? tier.minActivePlayers,
      }
      await assertUnique(em, scope, next)
      tier.label = next.label
      tier.minActivePlayers = next.minActivePlayers
      tier.updatedAt = new Date()
      return { tier, before, action: 'update' as const, scope }
    })
  },
  async undo({ ctx, logEntry }) {
    const before = logEntry.snapshotBefore as TierSnapshot | null | undefined
    if (!before?.id) throw new Error('[internal] missing tier snapshot for undo')
    const tier = await replayTier(ctx, before.id)
    tier.label = before.label
    tier.minActivePlayers = before.minActivePlayers
    tier.updatedAt = new Date()
    await ctx.transactionalEm?.flush()
  },
}

const deleteTierCommand: CommandHandler<Record<string, unknown>, TierCommandResult> = {
  id: 'pilot_register.tiers.delete',
  ...undoable,
  async execute(rawInput, ctx) {
    const input = tierDeleteSchema.parse(rawInput)
    const scope = await operatorSession(ctx)
    return tierTransaction(ctx, 'pilot_register.tiers.delete', async (em) => {
      const tier = await lockedTier(em, scope, input.id)
      if (!sameVersion(tier, input.updatedAt)) await pilotRegisterErrors.throw('version_conflict')
      const before = tierSnapshot(tier)
      const now = new Date()
      tier.deletedAt = now
      tier.updatedAt = now
      return { tier, before, action: 'delete' as const, scope }
    })
  },
  async undo({ ctx, logEntry }) {
    const tier = await replayTier(ctx, logEntry.resourceId)
    tier.deletedAt = null
    tier.updatedAt = new Date()
    await ctx.transactionalEm?.flush()
  },
}

registerCommand(createTierCommand)
registerCommand(updateTierCommand)
registerCommand(deleteTierCommand)
