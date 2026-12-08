// Commands of `web_push` (web push spec *API, Command, and Error Contracts*; REQ-WP01, REQ-WP03, REQ-WP04; #1123):
// subscribe (upsert by endpoint), remove a device and change the preferences — each on the caller's own rows only,
// in the session's tenant and organization, with an action-log entry (actor = the user). Ids only in the log, never an
// endpoint or a key: subscribe and remove log `replayable: false`, so the command bus keeps no redo input (their input
// carries the endpoint and the keys; #1260). The scope is the session's (`trustedScopeOf`) and the owner is `auth.sub`: there is no grant to
// check, a row of another user answers like an unknown one.
import { randomUUID } from 'node:crypto'
import { UniqueConstraintViolationException } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import { hashForLookup } from '@open-mercato/shared/lib/encryption/aes'
import { findOneWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { trustedScopeOf } from '@/modules/foundation'
import { webPushErrors } from '../api/errors'
import { PushPreference, PushSubscription } from '../data/entities'
import { preferencesInputSchema, removeInputSchema, subscribeInputSchema } from '../data/validators'
import { emitWebPushEvent } from '../events'
import { defaultCategories, mergeCategories, storedCategories } from '../lib/categories'
import { deviceLabel, devicesOverLimit } from '../lib/delivery-rules'
import { testEndpointsAllowed } from '../lib/endpoint-allow-list'
import { DEFAULT_QUIET_HOURS, isValidWindow } from '../lib/quiet-hours'
import { normalizedKeys, subscriptionProblem } from '../lib/subscription-input'
import { preferencesView, type PreferencesView } from '../services/preferences'
import { pushAvailability } from '../services/vapid'

type Scope = { tenantId: string; organizationId: string }

async function ownerOf(ctx: CommandRuntimeContext): Promise<{ scope: Scope; userId: string }> {
  const scope = trustedScopeOf(ctx)
  const userId = ctx.auth?.sub
  if (!scope || !userId) return webPushErrors.throw('subscription_not_found')
  return { scope, userId }
}

function emOf(ctx: CommandRuntimeContext): EntityManager {
  return ctx.transactionalEm ?? ctx.container.resolve<EntityManager>('em').fork()
}

async function ensurePreferences(em: EntityManager, scope: Scope, userId: string): Promise<void> {
  if (await em.findOne(PushPreference, { ...scope, userId })) return
  try {
    em.persist(
      em.create(PushPreference, {
        id: randomUUID(),
        ...scope,
        userId,
        categories: defaultCategories(),
        quietEnabled: DEFAULT_QUIET_HOURS.enabled,
        quietStart: DEFAULT_QUIET_HOURS.start,
        quietEnd: DEFAULT_QUIET_HOURS.end,
      }),
    )
    await em.flush()
  } catch (error: unknown) {
    // Two devices subscribed at once: the other request created the row.
    if (!(error instanceof UniqueConstraintViolationException)) throw error
  }
}

type SubscribeResult = {
  scope: Scope
  userId: string
  id: string
  created: boolean
  moved: boolean
  dropped: string[]
}

/**
 * #1236 (security report M-7): a user keeps at most `MAX_DEVICES_PER_USER` devices; the ones confirmed longest ago
 * are deleted when a new one arrives, never the new one. Their queued pushes settle `gone` at their next send.
 */
async function dropDevicesOverLimit(
  em: EntityManager,
  scope: Scope,
  userId: string,
  keepId: string,
): Promise<string[]> {
  const devices = await em.find(PushSubscription, { ...scope, userId }, { fields: ['id', 'confirmedAt', 'createdAt'] })
  const dropped = devicesOverLimit(devices, keepId)
  if (dropped.length > 0) await em.nativeDelete(PushSubscription, { ...scope, userId, id: { $in: dropped } })
  return dropped
}

const subscribeCommand: CommandHandler<Record<string, unknown>, SubscribeResult> = {
  id: 'web_push.subscriptions.upsert',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const { scope, userId } = await ownerOf(ctx)
    if (!(await pushAvailability()).available) return webPushErrors.throw('push_unavailable')
    const parsed = subscribeInputSchema.safeParse(rawInput)
    if (!parsed.success) return webPushErrors.throw('invalid_subscription')
    const input = parsed.data
    const problem = subscriptionProblem(input.endpoint, input.keys, testEndpointsAllowed(process.env))
    if (problem) return webPushErrors.throw(problem)
    const keys = normalizedKeys(input.keys) as NonNullable<ReturnType<typeof normalizedKeys>>
    const em = emOf(ctx)
    const now = new Date()
    const label =
      input.deviceLabel ??
      deviceLabel(ctx.request?.headers.get('user-agent')) ??
      (await resolveTranslations()).translate('web_push.device.generic', 'Browser')
    const endpointHash = hashForLookup(input.endpoint)
    const fields = {
      userId,
      endpoint: input.endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
      deviceLabel: label,
      confirmedAt: now,
    }
    const confirm = async (existing: PushSubscription): Promise<SubscribeResult> => {
      const moved = existing.userId !== userId
      Object.assign(existing, fields, {
        locale: input.locale ?? existing.locale ?? null,
        failureCount: 0,
        firstFailureAt: null,
      })
      await em.flush()
      return { scope, userId, id: existing.id, created: false, moved, dropped: [] }
    }
    const findExisting = () => findOneWithDecryption(em, PushSubscription, { ...scope, endpointHash }, undefined, scope)
    const existing = await findExisting()
    let result: SubscribeResult
    if (existing) {
      result = await confirm(existing)
    } else {
      const row = em.create(PushSubscription, {
        id: randomUUID(),
        ...scope,
        ...fields,
        endpointHash,
        locale: input.locale ?? null,
      })
      try {
        em.persist(row)
        await em.flush()
        result = { scope, userId, id: row.id, created: true, moved: false, dropped: [] }
      } catch (error: unknown) {
        // #1136: the same new endpoint arrived twice at once (app-start confirm and `pushsubscriptionchange`); the
        // other request inserted it, so this one drops its own row and confirms that one.
        if (!(error instanceof UniqueConstraintViolationException)) throw error
        em.clear()
        const winner = await findExisting()
        if (!winner) throw error
        result = await confirm(winner)
      }
    }
    await ensurePreferences(em, scope, userId)
    if (result.created || result.moved) {
      result.dropped = await dropDevicesOverLimit(em, scope, userId, result.id)
      await emitWebPushEvent('web_push.subscription.created', { id: result.id, userId, ...scope }, { persistent: true })
      for (const id of result.dropped) {
        await emitWebPushEvent('web_push.subscription.removed', { id, userId, ...scope }, { persistent: true })
      }
    }
    return result
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('web_push.audit.subscribe', 'Turn push notifications on for a device'),
      resourceKind: 'web_push.subscription',
      resourceId: result.id,
      tenantId: result.scope.tenantId,
      organizationId: result.scope.organizationId,
      snapshotAfter: {
        userId: result.userId,
        created: result.created,
        moved: result.moved,
        droppedDeviceIds: result.dropped,
      },
      // No redo input: the raw input carries the endpoint and the keys (#1260).
      replayable: false,
    }
  },
}

type RemoveResult = { scope: Scope; userId: string; id: string }

const removeCommand: CommandHandler<Record<string, unknown>, RemoveResult> = {
  id: 'web_push.subscriptions.remove',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const { scope, userId } = await ownerOf(ctx)
    const parsed = removeInputSchema.safeParse(rawInput)
    if (!parsed.success) return webPushErrors.throw('subscription_not_found')
    const em = emOf(ctx)
    const where = parsed.data.id
      ? { ...scope, userId, id: parsed.data.id }
      : { ...scope, userId, endpointHash: hashForLookup(parsed.data.endpoint ?? '') }
    const row = await em.findOne(PushSubscription, where, { fields: ['id'] })
    if (!row) return webPushErrors.throw('subscription_not_found')
    await em.nativeDelete(PushSubscription, { ...scope, userId, id: row.id })
    await emitWebPushEvent('web_push.subscription.removed', { id: row.id, userId, ...scope }, { persistent: true })
    return { scope, userId, id: row.id }
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('web_push.audit.remove', 'Remove a device from push notifications'),
      resourceKind: 'web_push.subscription',
      resourceId: result.id,
      tenantId: result.scope.tenantId,
      organizationId: result.scope.organizationId,
      snapshotBefore: { userId: result.userId },
      // No redo input: a removal by endpoint carries the endpoint (#1260).
      replayable: false,
    }
  },
}

type PreferencesResult = { scope: Scope; userId: string; id: string; view: PreferencesView }

const preferencesCommand: CommandHandler<Record<string, unknown>, PreferencesResult> = {
  id: 'web_push.preferences.update',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const { scope, userId } = await ownerOf(ctx)
    const parsed = preferencesInputSchema.safeParse(rawInput)
    if (!parsed.success) return webPushErrors.throw('invalid_preferences')
    const input = parsed.data
    const em = emOf(ctx)
    const row = await em.findOne(PushPreference, { ...scope, userId })
    const current = preferencesView(row)
    // Optimistic lock (REQ-WP04): the version the client read; no row yet = no version.
    const expected = input.updatedAt ?? null
    const stale = row
      ? expected === null || new Date(expected).getTime() !== row.updatedAt.getTime()
      : expected !== null
    if (stale) return webPushErrors.throw('push_preferences_conflict')
    const categories = input.categories
      ? mergeCategories(storedCategories(current.categories), input.categories)
      : storedCategories(current.categories)
    if (!categories) return webPushErrors.throw('invalid_preferences')
    const quietStart = input.quietStart ?? current.quietStart
    const quietEnd = input.quietEnd ?? current.quietEnd
    if (!isValidWindow(quietStart, quietEnd)) return webPushErrors.throw('invalid_preferences')
    const values = {
      categories,
      quietEnabled: input.quietEnabled ?? current.quietEnabled,
      quietStart,
      quietEnd,
      offerDismissedAt:
        input.offerDismissed === undefined ? (row?.offerDismissedAt ?? null) : input.offerDismissed ? new Date() : null,
      updatedAt: new Date(),
    }
    if (row) {
      // #1136: the version check and the write are one statement, so two quick saves of the same version cannot both
      // pass — the second one changes no row and answers 409.
      const changed = await em.nativeUpdate(
        PushPreference,
        { ...scope, userId, id: row.id, updatedAt: row.updatedAt },
        values,
      )
      if (changed === 0) return webPushErrors.throw('push_preferences_conflict')
      return { scope, userId, id: row.id, view: preferencesView(values) }
    }
    const target = em.create(PushPreference, { id: randomUUID(), ...scope, userId, ...values })
    try {
      em.persist(target)
      await em.flush()
    } catch (error: unknown) {
      if (error instanceof UniqueConstraintViolationException) return webPushErrors.throw('push_preferences_conflict')
      throw error
    }
    return { scope, userId, id: target.id, view: preferencesView(target) }
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('web_push.audit.preferences', 'Change push notification preferences'),
      resourceKind: 'web_push.preferences',
      resourceId: result.id,
      tenantId: result.scope.tenantId,
      organizationId: result.scope.organizationId,
      snapshotAfter: {
        categories: result.view.categories,
        quietEnabled: result.view.quietEnabled,
        quietStart: result.view.quietStart,
        quietEnd: result.view.quietEnd,
      },
    }
  },
}

registerCommand(subscribeCommand)
registerCommand(removeCommand)
registerCommand(preferencesCommand)
