// `payments.stripe_keys.save` (club payments spec REQ-012b, DD-43; owner decision of 2026-12-03 on #1147): the club
// administrator or the treasurer enters and rotates the club's own Stripe keys. In order: the club-wide grant and the
// lock token of the stored keys (one write transaction), the shape of the three keys, the account check against
// Stripe, then the store through the platform's credential and state services (`services/stripe-keys.ts`).
//
// Write-only and secret-free audit: the snapshots hold the mode and the last four characters only, and the entry is
// `replayable: false`, so the command bus stores no redo input — the keys never reach `action_logs`. Not undoable:
// undoing would need the previous keys, which nobody may keep.
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import type { ActingRole } from '@vereino/core'
import { authorizeScoped, trustedScopeOf, type AuthorizeScopedSpec } from '@/modules/foundation'
import { paymentsErrors } from '../api/errors'
import { stripeKeysSaveSchema } from '../data/validators'
import { stripeKeysProblem, stripeKeysSummary, type StripeKeys, type StripeKeysSummary } from '../lib/stripe-keys'
import {
  storeStripeKeys,
  storedStripeKeysSummary,
  storedStripeKeysVersion,
  stripeAccountOf,
} from '../services/stripe-keys'
import { PAYMENTS_WRITE_KINDS, inWriteTransaction } from './shared'

export const PAYMENTS_STRIPE_KEYS_RESOURCE_KIND = 'payments.stripe_keys'

/** The stored keys as a lock target: the organization id, and the credentials row's version (epoch before any). */
type StripeKeysTarget = { id: string; tenantId: string; organizationId: string; updatedAt: Date; stored: boolean }

export type StripeKeysSnapshot = StripeKeysSummary & { accountId?: string }

export type StripeKeysCommandResult = {
  scope: { tenantId: string; organizationId: string }
  actingRole: ActingRole
  before: StripeKeysSnapshot
  after: StripeKeysSnapshot
}

function keysSpec(ctx: CommandRuntimeContext): AuthorizeScopedSpec<typeof stripeKeysSaveSchema, StripeKeysTarget> {
  const trusted = trustedScopeOf(ctx)
  return {
    input: stripeKeysSaveSchema,
    resourceKind: PAYMENTS_STRIPE_KEYS_RESOURCE_KIND,
    allowedKinds: PAYMENTS_WRITE_KINDS,
    loadTarget: async () => {
      if (!trusted) return null
      const version = await storedStripeKeysVersion(ctx.container, trusted)
      return { ...trusted, id: trusted.organizationId, updatedAt: version ?? new Date(0), stored: version !== null }
    },
    // Before the first save there is no version the client could have read.
    acceptsMissingToken: (target) => !target.stored,
    resolveTarget: (_parsed, target, scope) => ({
      id: target?.id ?? scope.organizationId,
      tenantId: target?.tenantId ?? scope.tenantId,
      organizationId: target?.organizationId ?? scope.organizationId,
    }),
  }
}

const saveStripeKeysCommand: CommandHandler<Record<string, unknown>, StripeKeysCommandResult> = {
  id: 'payments.stripe_keys.save',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const authorized = await inWriteTransaction(ctx, 'payments.stripe_keys.save', (em: EntityManager) =>
      authorizeScoped(keysSpec(ctx), rawInput, ctx, em),
    )
    const scope = { tenantId: authorized.tenantId, organizationId: authorized.organizationId }
    const keys: StripeKeys = authorized.parsed
    const problem = stripeKeysProblem(keys)
    if (problem) await paymentsErrors.throw(problem.code, { field: problem.field })
    const accountId =
      (await stripeAccountOf(ctx.container, keys)) ??
      (await paymentsErrors.throw('stripe_account_unreachable', { field: 'secretKey' }))
    const before = await storedStripeKeysSummary(ctx.container, scope)
    const after = stripeKeysSummary({ ...keys })
    await storeStripeKeys(ctx.container, scope, keys, { mode: after.mode ?? 'unknown', accountId })
    return { scope, actingRole: authorized.actingRole, before, after: { ...after, accountId } }
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('payments.audit.stripeKeys.save', "Save the club's Stripe keys"),
      resourceKind: PAYMENTS_STRIPE_KEYS_RESOURCE_KIND,
      resourceId: result.scope.organizationId,
      tenantId: result.scope.tenantId,
      organizationId: result.scope.organizationId,
      snapshotBefore: result.before,
      snapshotAfter: result.after,
      context: { actingRole: result.actingRole },
      // No redo input: the raw input carries the keys (DD-43).
      replayable: false,
    }
  },
}

registerCommand(saveStripeKeysCommand)
