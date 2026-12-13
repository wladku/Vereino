// The encryption map sync of existing tenants (#1433): `foundation encryption-keys sync-maps` (every deploy's pre-deploy
// step, `scripts/vereino-predeploy.sh`) and the map step of a club restore. For one tenant it adds the maps and fields
// the modules declare and the tenant lacks (`lib/encryption-map-sync.ts` plans them), then encrypts the values those
// new fields already hold, so `foundation encryption-keys verify` finds no plaintext for them. Idempotent: a second run
// finds nothing to add. Every query is narrowed to the one tenant; the tenants come from the DD-K11 listing (shell) or
// from the restore's own club.
import type { EntityManager } from '@mikro-orm/postgresql'
import { isEncryptedPayloadShape } from '@open-mercato/shared/lib/encryption/aes'
import { resolveEntityIdFromMetadata } from '@open-mercato/shared/lib/encryption/entityIds'
import { forgetEncryptionPolicyMemo } from '@open-mercato/shared/lib/encryption/policyMemo'
import { isTenantDataEncryptionEnabled } from '@open-mercato/shared/lib/encryption/toggles'
import type { TenantDataEncryptionService } from '@open-mercato/shared/lib/encryption/tenantDataEncryptionService'
import { listEntityMetadata } from '@open-mercato/shared/lib/db/entityMetadata'
import { getCliModules, getDefaultEncryptionMaps } from '@open-mercato/shared/modules/registry'
import {
  addedFieldsByEntity,
  declaredTenantMaps,
  fieldsJson,
  isEmptyPlan,
  planMapSync,
  propertyCandidates,
  type DeclaredMap,
  type MapFieldRule,
  type MapSyncPlan,
} from '../lib/encryption-map-sync'
import {
  appendTenantEncryptionMapField,
  insertTenantEncryptionMap,
  tenantEncryptionMapRows,
  tenantRowsWithValues,
  updateRowColumnsIfUnchanged,
} from '../data/queries'
import { isSealedEmptyString } from '../lib/key-store'

/** What the sync did (or, in a dry run, would do) in one tenant. */
export type TenantMapSyncResult = {
  /** `entityId` of each map added, with the organization it was added for. */
  mapsAdded: Array<{ entityId: string; organizationId: string | null }>
  /** `entityId.field` of each field added to a map the tenant had. */
  fieldsAdded: string[]
  /** Declared maps the tenant keeps switched off: left as they are. */
  inactive: string[]
  /** Rows whose existing values of the added fields were encrypted, per entity. */
  rowsEncrypted: Record<string, number>
  /** Rows holding a value that is not text in an added field: left as they are (the platform's `entities
   * rotate-encryption-key --tenant <id>` encrypts them). */
  rowsUnsupported: Record<string, number>
}

/**
 * The sync could not finish a tenant: a row changed while it ran, or the tenant's key could not be read. Thrown inside
 * the tenant's transaction, so its added maps roll back with it and the next run starts the tenant again.
 */
export class MapSyncIncompleteError extends Error {
  constructor(
    readonly reason: 'row_changed' | 'not_encrypted',
    readonly entityId: string,
  ) {
    super(`[internal] encryption map sync incomplete: ${reason} (${entityId})`)
    this.name = 'MapSyncIncompleteError'
  }
}

/** The tenant-scoped maps the enabled modules declare (`encryption.ts` of every module). */
export function declaredMapsOfModules(): DeclaredMap[] {
  return declaredTenantMaps(getDefaultEncryptionMaps(getCliModules()))
}

type Meta = {
  tableName?: string
  primaryKeys?: string[]
  properties?: Record<string, { fieldNames?: string[] } | undefined>
}

function metadataByEntityId(em: EntityManager): Map<string, Meta> {
  const byId = new Map<string, Meta>()
  for (const meta of listEntityMetadata(em)) {
    const id = resolveEntityIdFromMetadata(meta)
    if (id) byId.set(id, meta as Meta)
  }
  return byId
}

function columnOf(meta: Meta, field: string): string | null {
  for (const candidate of propertyCandidates(field)) {
    const column = meta.properties?.[candidate]?.fieldNames?.[0]
    if (column) return column
  }
  return null
}

async function applyPlan(em: EntityManager, tenantId: string, plan: MapSyncPlan): Promise<void> {
  for (const insert of plan.inserts) {
    await insertTenantEncryptionMap(em, {
      entityId: insert.entityId,
      tenantId,
      organizationId: insert.organizationId,
      fieldsJson: fieldsJson(insert.fields),
    })
  }
  for (const append of plan.appends) {
    for (const rule of append.fields) {
      await appendTenantEncryptionMapField(em, {
        id: append.id,
        tenantId,
        field: rule.field,
        ruleJson: fieldsJson([rule]),
      })
    }
  }
  // Policies are read per unit of work; this one must not keep the reads it made before the maps changed.
  forgetEncryptionPolicyMemo(em)
}

/** Encrypts the plain values one entity's added fields hold in the tenant; counts the rows encrypted and those left (not text). */
async function encryptExistingValues(
  em: EntityManager,
  encryption: TenantDataEncryptionService,
  meta: Meta,
  input: { entityId: string; fields: MapFieldRule[]; tenantId: string; dryRun: boolean },
): Promise<{ encrypted: number; unsupported: number }> {
  const result = { encrypted: 0, unsupported: 0 }
  const primaryKey = meta.primaryKeys?.[0] ?? 'id'
  const hasScope = ['tenant_id', 'organization_id'].every((column) =>
    Object.values(meta.properties ?? {}).some((prop) => prop?.fieldNames?.[0] === column),
  )
  if (!meta.tableName || !hasScope) return result
  const columns = new Map<string, string>()
  for (const rule of input.fields) {
    const column = columnOf(meta, rule.field)
    if (column) columns.set(rule.field, column)
    const hashColumn = rule.hashField ? columnOf(meta, rule.hashField) : null
    if (rule.hashField && hashColumn) columns.set(rule.hashField, hashColumn)
  }
  const valueColumns = input.fields.map((rule) => columns.get(rule.field)).filter((c): c is string => Boolean(c))
  if (valueColumns.length === 0) return result
  const rows = await tenantRowsWithValues(em, {
    table: meta.tableName,
    primaryKey,
    columns: [...new Set(columns.values())],
    valueColumns,
    tenantId: input.tenantId,
  })
  for (const row of rows) {
    const payload: Record<string, unknown> = {}
    let unsupported = false
    for (const rule of input.fields) {
      const column = columns.get(rule.field)
      const value = column ? row[column] : null
      // A sealed empty string is ciphertext too (#1523): sealing it again would store a value no read opens once.
      if (value === null || value === undefined || isEncryptedPayloadShape(value) || isSealedEmptyString(value))
        continue
      if (typeof value !== 'string') {
        unsupported = true
        continue
      }
      payload[rule.field] = value
      const hashColumn = rule.hashField ? columns.get(rule.hashField) : undefined
      if (rule.hashField && hashColumn) payload[rule.hashField] = row[hashColumn]
    }
    if (unsupported) result.unsupported += 1
    if (Object.keys(payload).length === 0) continue
    if (input.dryRun) {
      result.encrypted += 1
      continue
    }
    const sealed = await encryption.encryptEntityPayload(
      input.entityId,
      payload,
      input.tenantId,
      (row.organization_id as string | null) ?? null,
      { em },
    )
    const updates: Record<string, unknown> = {}
    const previous: Record<string, unknown> = {}
    for (const key of Object.keys(payload)) {
      const column = columns.get(key) as string
      if (sealed[key] === undefined || sealed[key] === row[column]) continue
      updates[column] = sealed[key]
      previous[column] = row[column]
    }
    // The service hands the payload back unchanged when it has no key for the tenant: never report that as done.
    if (Object.keys(updates).length === 0) throw new MapSyncIncompleteError('not_encrypted', input.entityId)
    const written = await updateRowColumnsIfUnchanged(em, {
      table: meta.tableName,
      primaryKey,
      id: row[primaryKey],
      tenantId: input.tenantId,
      updates,
      previous,
    })
    if (!written) throw new MapSyncIncompleteError('row_changed', input.entityId)
    result.encrypted += 1
  }
  return result
}

/**
 * Brings one tenant's encryption maps up to the declared ones and encrypts the existing values of every field it
 * added. With `dryRun` it writes nothing and counts the rows it would encrypt. Call it inside a transaction (the shell
 * command opens one per tenant, a restore runs it in its own): a `MapSyncIncompleteError` then rolls the added maps back
 * too, so a tenant never keeps a new map over values left in plain text. `reencrypt` encrypts the plain values of every
 * declared field of the tenant, not only of the added ones (an operator's repair, e.g. after writes of an old release).
 */
export async function syncTenantEncryptionMaps(
  em: EntityManager,
  encryption: TenantDataEncryptionService | null,
  input: { tenantId: string; declared?: DeclaredMap[]; dryRun?: boolean; reencrypt?: boolean },
): Promise<TenantMapSyncResult> {
  const declared = input.declared ?? declaredMapsOfModules()
  const dryRun = input.dryRun === true
  const stored = await tenantEncryptionMapRows(em, input.tenantId)
  const plan = planMapSync(declared, stored)
  const result: TenantMapSyncResult = {
    mapsAdded: plan.inserts.map(({ entityId, organizationId }) => ({ entityId, organizationId })),
    fieldsAdded: plan.appends.flatMap((append) => append.fields.map((rule) => `${append.entityId}.${rule.field}`)),
    inactive: plan.inactive,
    rowsEncrypted: {},
    rowsUnsupported: {},
  }
  if (!dryRun && !isEmptyPlan(plan)) await applyPlan(em, input.tenantId, plan)
  const toEncrypt = input.reencrypt
    ? new Map(
        declared
          .filter((map) => stored.some((row) => row.isActive) && !plan.inactive.includes(map.entityId))
          .map((map) => [map.entityId, map.fields] as const),
      )
    : addedFieldsByEntity(plan)
  if (toEncrypt.size === 0 || !encryption) return result
  const metaById = metadataByEntityId(em)
  for (const [entityId, fields] of toEncrypt) {
    const meta = metaById.get(entityId)
    if (!meta) continue
    const counts = await encryptExistingValues(em, encryption, meta, {
      entityId,
      fields,
      tenantId: input.tenantId,
      dryRun,
    })
    if (counts.encrypted > 0) result.rowsEncrypted[entityId] = counts.encrypted
    if (counts.unsupported > 0) result.rowsUnsupported[entityId] = counts.unsupported
  }
  return result
}

/** Whether the sync has anything to do in this environment: with tenant data encryption off, no map is read. */
export function mapSyncEnabled(): boolean {
  return isTenantDataEncryptionEnabled()
}
