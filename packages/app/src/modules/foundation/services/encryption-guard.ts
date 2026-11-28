// Fail-closed write guard of the key store (key-store spec #740, DD-K12, Q-K04). In the installed platform (0.9.0) a
// Vault fault switches encryption off for writes: `TenantDataEncryptionService.encryptEntityPayload` returns the
// payload unchanged when the KMS is unhealthy (one 5xx or a timeout opens the breaker for 30 s) or hands back no DEK
// (a revoked token answers 403), and the encryption subscriber then lets plaintext through. With
// `VEREINO_KEY_STORE=vault` this guard refuses such a flush with 503 `key_store_unavailable`, so personal data is never
// written in plaintext while no key is reachable. Derived mode never reaches those paths and is not guarded.
//
// Order matters: MikroORM runs subscribers in registration order, and the platform registers its encryption subscriber
// at the end of `createRequestContainer`, after every module DI registrar. A guard registered from `di.ts` would run
// before encryption and see plaintext. So `di.ts` registers an installer whose `beforeFlush` appends the guard on the
// first flush of an event manager — by then the encryption subscriber is there, and the guard reads what will be
// written. Forks clone the event manager with both in the same order.
//
// Covered: create and update through the unit of work. Not covered (no ORM event): `nativeInsert`/`nativeUpdate`, raw
// SQL, upserts, custom-field values and query-index documents; Vereino writes encrypted columns through the unit of
// work, and the gaps are filed upstream with DD-K07.
import type { EntityManager, EventArgs, EventSubscriber, FlushEventArgs } from '@mikro-orm/core'
import type { AppContainer } from '@open-mercato/shared/lib/di/container'
import { isEncryptedPayloadShape } from '@open-mercato/shared/lib/encryption/aes'
import { resolveEntityIdFromMetadata } from '@open-mercato/shared/lib/encryption/entityIds'
import type { TenantDataEncryptionService } from '@open-mercato/shared/lib/encryption/tenantDataEncryptionService'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { foundationErrors } from '../api/errors'
import { guardedKeys, strayAliasKeys, unencryptedWrites, type GuardedField } from '../lib/key-store'
import { keyStoreModeOf } from './key-store'

const logger = createLogger('foundation').child({ component: 'key-store-guard' })

const installers = new WeakSet<object>()

type EncryptionServiceOf = () => Pick<TenantDataEncryptionService, 'isEnabled' | 'getEncryptedFieldNames'> | null

type Scoped = { tenantId?: unknown; tenant_id?: unknown; organizationId?: unknown; organization_id?: unknown }

function scopeOf(entity: Scoped): { tenantId: string | null; organizationId: string | null } {
  const tenantId = entity.tenantId ?? entity.tenant_id ?? null
  const organizationId = entity.organizationId ?? entity.organization_id ?? null
  return {
    tenantId: typeof tenantId === 'string' && tenantId ? tenantId : null,
    organizationId: typeof organizationId === 'string' && organizationId ? organizationId : null,
  }
}

function guardedFields(meta: EventArgs<object>['meta'], names: readonly string[]): GuardedField[] {
  const properties = (meta?.properties ?? {}) as Record<string, { fieldNames?: string[] } | undefined>
  return names.map((field) => {
    const property = guardedKeys(field, undefined).find((key) => properties[key] !== undefined)
    return { field, keys: guardedKeys(field, property ? properties[property]?.fieldNames?.[0] : undefined) }
  })
}

/** Marks the guard subscriber, so an installer on a cloned event manager sees it is already there. */
const GUARD = Symbol('vereino.keyStoreGuard')

function guardSubscriber(encryptionService: EncryptionServiceOf): EventSubscriber {
  const check = async (args: EventArgs<object>): Promise<void> => {
    const payload = (args.changeSet?.payload ?? null) as Record<string, unknown> | null
    if (!payload) return
    const { tenantId, organizationId } = scopeOf(args.entity)
    // The platform seals tenant data under the tenant's key; a row without a tenant has none in either mode.
    if (!tenantId) return
    const entityId = resolveEntityIdFromMetadata(args.meta)
    if (!entityId) return
    const service = encryptionService()
    if (!service) return
    const names = await service.getEncryptedFieldNames(entityId, tenantId, organizationId, {
      ignoreRuntimeHealth: true,
      em: args.em as never,
    })
    if (names.length === 0) return
    const fields = unencryptedWrites(
      payload,
      guardedFields(args.meta, names),
      isEncryptedPayloadShape,
      service.isEnabled(),
    )
    if (fields.length === 0) return
    logger.error('Refused a write of encrypted fields while no data-encryption key is reachable', {
      entityId,
      tenantId,
      fields,
    })
    await foundationErrors.throw('key_store_unavailable')
  }
  return Object.assign(
    {
      beforeCreate: (args: EventArgs<object>) => check(args),
      beforeUpdate: (args: EventArgs<object>) => check(args),
    },
    { [GUARD]: true },
  ) as EventSubscriber
}

function installer(encryptionService: EncryptionServiceOf): EventSubscriber {
  return {
    beforeFlush(args: FlushEventArgs) {
      const eventManager = args.em.getEventManager()
      for (const subscriber of eventManager.getSubscribers()) if (GUARD in subscriber) return
      eventManager.registerSubscriber(guardSubscriber(encryptionService))
    },
  }
}

const aliasCleaners = new WeakSet<object>()

/**
 * Drops the snake_case/camelCase alias keys Open Mercato 0.10.1 copies onto a managed action log when it decrypts it in
 * place (`ActionLogService.decryptEntries`), before the platform's encryption subscriber runs. With the aliases there,
 * that subscriber seals the alias and leaves the mapped JSON property plaintext, so the next flush of the decrypted log
 * — an atomic-replay undo flushes it with its own changes — would write `command_payload`, `snapshot_before`,
 * `context_json`, … unencrypted, in either key-store mode (the guard above refuses it in `vault` mode). Registered
 * from `di.ts`, so it runs before the encryption subscriber (lesson `module-di-subscribers-run-before-platform-encryption`);
 * forks and transactions share or clone the event manager and keep it. Registering twice is a no-op.
 */
export function registerEncryptionAliasCleanup(em: Pick<EntityManager, 'getEventManager'> | null): void {
  const eventManager = em?.getEventManager()
  if (!eventManager || aliasCleaners.has(eventManager)) return
  const clean = (args: EventArgs<object>): void => {
    const entity = args.entity as Record<string, unknown>
    const properties = new Set(Object.keys(args.meta?.properties ?? {}))
    for (const key of strayAliasKeys(Object.keys(entity), properties)) Reflect.deleteProperty(entity, key)
  }
  eventManager.registerSubscriber({ beforeCreate: clean, beforeUpdate: clean })
  aliasCleaners.add(eventManager)
}

/**
 * Registers the guard's installer on a request container's `em` when this process runs `VEREINO_KEY_STORE=vault`.
 * Registering twice on one event manager is a no-op.
 */
export function registerEncryptionGuard(
  container: Pick<AppContainer, 'resolve' | 'hasRegistration'>,
  em: Pick<EntityManager, 'getEventManager'> | null,
  env: NodeJS.ProcessEnv = process.env,
): void {
  if (keyStoreModeOf(env) !== 'vault') return
  const eventManager = em?.getEventManager()
  if (!eventManager || installers.has(eventManager)) return
  const encryptionService: EncryptionServiceOf = () =>
    container.hasRegistration('tenantEncryptionService')
      ? container.resolve<TenantDataEncryptionService>('tenantEncryptionService')
      : null
  eventManager.registerSubscriber(installer(encryptionService))
  installers.add(eventManager)
}
