// The `foundation encryption-keys` commands (key-store spec #740, *API, Command, and Error Contracts*, J-K01, DD-K11):
//
//   yarn mercato foundation encryption-keys status         (--all | --club <slug> | --tenant <id>)
//   yarn mercato foundation encryption-keys import-derived (--all | --club <slug> | --tenant <id>) [--dry-run]
//   yarn mercato foundation encryption-keys verify         (--all | --club <slug> | --tenant <id>)
//   yarn mercato foundation encryption-keys sync-maps      (--all | --club <slug> | --tenant <id>) [--dry-run] [--reencrypt]
//
// `sync-maps` (#1433, every deploy's pre-deploy step) adds the encryption maps and fields the modules declare and a
// tenant lacks, and encrypts the values the added fields already hold (`services/encryption-map-sync.ts`); one
// transaction per tenant.
//
// Shell only (`railway run`). Each prints one JSON line with a `status`; `attention`, `conflict` and `refused` exit 1.
// They walk every tenant of the instance (the DD-K11 listing), clubs by slug and other tenants by id, and print key
// fingerprints, never keys. `status` and `verify` read keys the way this environment's app does: from Vault with
// `VAULT_TOKEN` in `vault` mode, derived from the fallback secret in `derived` mode. `import-derived` copies the derived
// key of each tenant into the Vault named by `VEREINO_KEY_IMPORT_VAULT_ADDR`/`_TOKEN` with check-and-set 0, reads it
// back and compares fingerprints; it refuses to run with `VAULT_ADDR`/`VAULT_TOKEN` set, so its source is never Vault.
import type { EntityManager } from '@mikro-orm/postgresql'
import { decryptWithAesGcm, isEncryptedPayloadShape } from '@open-mercato/shared/lib/encryption/aes'
import { resolveEntityIdFromMetadata } from '@open-mercato/shared/lib/encryption/entityIds'
import { createKmsService } from '@open-mercato/shared/lib/encryption/kms'
import { listEntityMetadata } from '@open-mercato/shared/lib/db/entityMetadata'
import {
  checkStoredValue,
  importDecision,
  importEnvProblem,
  keyFingerprint,
  orphanKeys,
  selectTenants,
  tallyRow,
  tokenExpiry,
  type EncryptionKeysArgs,
  type KeyRead,
  type KeyStoreTenant,
  type RowTally,
} from '../lib/key-store'
import { encryptedColumnValues, encryptionMapsOfTenant, listKeyStoreTenants } from '../data/queries'
import { KeyStoreUnreachableError, keyStoreModeOf, vaultKeyStore, type VaultKeyStore } from './key-store'
import type { TenantDataEncryptionService } from '@open-mercato/shared/lib/encryption/tenantDataEncryptionService'
import {
  MapSyncIncompleteError,
  declaredMapsOfModules,
  mapSyncEnabled,
  syncTenantEncryptionMaps,
} from './encryption-map-sync'

export type CommandOutput = Record<string, unknown> & { status: string }
export type CommandResult = { output: CommandOutput; ok: boolean }

type Env = NodeJS.ProcessEnv

const label = (tenant: KeyStoreTenant) =>
  tenant.slug ? { slug: tenant.slug, tenantId: tenant.tenantId } : { tenantId: tenant.tenantId }

function refused(reason: string, extra: Record<string, unknown> = {}): CommandResult {
  return { output: { status: 'refused', reason, ...extra }, ok: false }
}

/** The key source of this environment: Vault (app token) in `vault` mode, the platform's derived key otherwise. */
type KeySource =
  | { mode: 'vault'; store: VaultKeyStore; read: (tenantId: string) => Promise<KeyRead> }
  | { mode: 'derived'; read: (tenantId: string) => Promise<KeyRead> }

function keySource(env: Env): KeySource | CommandResult {
  if (keyStoreModeOf(env) === 'vault') {
    const addr = (env.VAULT_ADDR ?? '').trim()
    const token = (env.VAULT_TOKEN ?? '').trim()
    if (!addr || !token) return refused('key_store_token_missing')
    const store = vaultKeyStore({ addr, token, kvPath: env.VAULT_KV_PATH })
    return { mode: 'vault', store, read: (tenantId) => store.readKey(tenantId) }
  }
  const kms = createKmsService()
  return {
    mode: 'derived',
    read: async (tenantId) => {
      const dek = await kms.getTenantDek(tenantId)
      return dek ? { state: 'stored', key: dek.key, version: null } : { state: 'missing' }
    },
  }
}

async function tenantsOf(em: EntityManager, args: EncryptionKeysArgs): Promise<KeyStoreTenant[] | CommandResult> {
  const listed = await listKeyStoreTenants(em)
  const tenants = selectTenants(args.target, listed)
  if (tenants.length === 0 && args.target.kind === 'club') return refused('club_not_found', { slug: args.target.slug })
  return tenants
}

export async function encryptionKeysStatus(
  em: EntityManager,
  args: EncryptionKeysArgs,
  env: Env = process.env,
  now = new Date(),
): Promise<CommandResult> {
  const source = keySource(env)
  if ('output' in source) return source
  const tenants = await tenantsOf(em, args)
  if (!Array.isArray(tenants)) return tenants
  let vault: Record<string, unknown> | null = null
  let healthy = true
  let orphans: string[] | null = null
  if (source.mode === 'vault') {
    const health = await source.store.health()
    if (health !== 'ready') return refused('key_store_unreachable', { vault: { health } })
    const expiry = tokenExpiry(await source.store.lookupSelf(), now)
    vault = {
      health,
      tokenExpiresAt: expiry.expiresAt,
      tokenDaysLeft: expiry.daysLeft,
      tokenExpiringSoon: expiry.expiringSoon,
    }
    if (expiry.expiringSoon) healthy = false
    // The app token may not list keys; the operator token, when given to this run, may (orphans of deleted clubs).
    const adminToken = (env.VAULT_ADMIN_TOKEN ?? '').trim()
    const lister = adminToken
      ? vaultKeyStore({ addr: String(env.VAULT_ADDR), token: adminToken, kvPath: env.VAULT_KV_PATH })
      : source.store
    const names = await lister.listKeyNames()
    if (names && args.target.kind === 'all') {
      orphans = orphanKeys(names, new Set((await listKeyStoreTenants(em)).map((tenant) => tenant.tenantId)))
    }
  }
  const rows = []
  for (const tenant of tenants) {
    const read = await source.read(tenant.tenantId)
    const key = read.state === 'stored' ? (source.mode === 'vault' ? 'stored' : 'derived') : read.state
    if (key !== 'stored' && key !== 'derived') healthy = false
    rows.push({ ...label(tenant), key, fingerprint: read.state === 'stored' ? keyFingerprint(read.key) : null })
  }
  return {
    output: { status: healthy ? 'ok' : 'attention', mode: source.mode, vault, tenants: rows, orphans },
    ok: healthy,
  }
}

export async function encryptionKeysImport(
  em: EntityManager,
  args: EncryptionKeysArgs,
  env: Env = process.env,
): Promise<CommandResult> {
  const problem = importEnvProblem(env)
  if (problem) return refused(problem)
  const target = vaultKeyStore({
    addr: String(env.VEREINO_KEY_IMPORT_VAULT_ADDR),
    token: String(env.VEREINO_KEY_IMPORT_VAULT_TOKEN),
    kvPath: env.VAULT_KV_PATH,
  })
  if ((await target.health()) !== 'ready') return refused('key_store_unreachable')
  const tenants = await tenantsOf(em, args)
  if (!Array.isArray(tenants)) return tenants
  const derived = createKmsService()
  const rows: Array<Record<string, unknown>> = []
  for (const tenant of tenants) {
    const dek = await derived.getTenantDek(tenant.tenantId)
    if (!dek) return refused('fallback_secret_missing')
    const fingerprint = keyFingerprint(dek.key)
    const stored = await target.readKey(tenant.tenantId)
    if (stored.state === 'denied') return refused('key_store_token_missing', { tenants: rows })
    const decision = importDecision(dek.key, stored)
    if (decision === 'conflict') {
      rows.push({
        ...label(tenant),
        result: 'conflict',
        fingerprint,
        storedFingerprint: stored.state === 'stored' ? keyFingerprint(stored.key) : null,
      })
      return { output: { status: 'conflict', dryRun: args.dryRun, tenants: rows }, ok: false }
    }
    if (decision === 'present') {
      rows.push({ ...label(tenant), result: 'present', fingerprint })
      continue
    }
    if (args.dryRun) {
      rows.push({ ...label(tenant), result: 'would import', fingerprint })
      continue
    }
    const written = await target.createKey(tenant.tenantId, dek.key)
    if (written === 'denied') return refused('key_store_token_missing', { tenants: rows })
    // Read back: the stored bytes must be the derived key, whether this run wrote them or a concurrent writer won
    // the check-and-set with the same key (then it is `present`).
    const back = await target.readKey(tenant.tenantId)
    if (back.state !== 'stored' || back.key !== dek.key) {
      rows.push({ ...label(tenant), result: 'conflict', fingerprint })
      return { output: { status: 'conflict', dryRun: false, tenants: rows }, ok: false }
    }
    rows.push({ ...label(tenant), result: written === 'created' ? 'imported' : 'present', fingerprint })
  }
  return { output: { status: 'ok', dryRun: args.dryRun, tenants: rows }, ok: true }
}

type FieldRule = { field: string }

function fieldsOf(raw: unknown): string[] {
  const list = typeof raw === 'string' ? (JSON.parse(raw) as unknown) : raw
  if (!Array.isArray(list)) return []
  return list
    .map((rule) => (rule && typeof rule === 'object' ? (rule as FieldRule).field : null))
    .filter((field): field is string => typeof field === 'string' && field.length > 0)
}

type Meta = { tableName?: string; properties?: Record<string, { fieldNames?: string[]; name?: string } | undefined> }

/** The column of an encryption-map field (maps name columns in snake_case, properties are camelCase). */
function columnOf(meta: Meta, field: string): string | null {
  for (const candidate of [field, field.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())]) {
    const column = meta.properties?.[candidate]?.fieldNames?.[0]
    if (column) return column
  }
  return null
}

export async function encryptionKeysVerify(
  em: EntityManager,
  args: EncryptionKeysArgs,
  env: Env = process.env,
): Promise<CommandResult> {
  const source = keySource(env)
  if ('output' in source) return source
  const tenants = await tenantsOf(em, args)
  if (!Array.isArray(tenants)) return tenants
  const metaById = new Map<string, Meta>()
  for (const meta of listEntityMetadata(em)) {
    const id = resolveEntityIdFromMetadata(meta)
    if (id) metaById.set(id, meta)
  }
  let ok = true
  const rows = []
  for (const tenant of tenants) {
    const read = await source.read(tenant.tenantId)
    const key = read.state === 'stored' ? read.key : null
    const decrypt = key ? (value: string) => decryptWithAesGcm(value, key) : null
    const fieldsByEntity = new Map<string, Set<string>>()
    for (const map of await encryptionMapsOfTenant(em, tenant.tenantId)) {
      const set = fieldsByEntity.get(map.entityId) ?? new Set<string>()
      for (const field of fieldsOf(map.fields)) set.add(field)
      fieldsByEntity.set(map.entityId, set)
    }
    const entities: Record<string, RowTally> = {}
    const total: RowTally = { rows: 0, decrypts: 0, fails: 0, plaintext: 0 }
    for (const [entityId, fields] of fieldsByEntity) {
      const meta = metaById.get(entityId)
      const hasTenant = Object.values(meta?.properties ?? {}).some((prop) => prop?.fieldNames?.[0] === 'tenant_id')
      if (!meta?.tableName || !hasTenant) continue
      const columns = [...fields]
        .map((field) => columnOf(meta, field))
        .filter((column): column is string => column !== null)
      if (columns.length === 0) continue
      let tally: RowTally = { rows: 0, decrypts: 0, fails: 0, plaintext: 0 }
      for (const row of await encryptedColumnValues(em, meta.tableName, columns, tenant.tenantId)) {
        const checks = columns.map((column) => checkStoredValue(row[column], isEncryptedPayloadShape, decrypt))
        if (checks.every((check) => check === null)) continue
        tally = tallyRow(tally, checks)
      }
      if (tally.rows === 0) continue
      entities[entityId] = tally
      total.rows += tally.rows
      total.decrypts += tally.decrypts
      total.fails += tally.fails
      total.plaintext += tally.plaintext
    }
    if (total.fails > 0) ok = false
    rows.push({
      ...label(tenant),
      key: read.state,
      fingerprint: key ? keyFingerprint(key) : null,
      ...total,
      entities,
    })
  }
  return { output: { status: ok ? 'ok' : 'attention', mode: source.mode, tenants: rows }, ok }
}

/**
 * `sync-maps` (#1433): per tenant, in its own transaction, the declared maps and fields it lacks and the encryption of
 * the values they already hold. Prints the tenants it changed (or, with `--dry-run`, would change) and counts the
 * others. A tenant the sync cannot finish (a row changed meanwhile, no key) keeps nothing of the run and makes the
 * status `attention`; the other tenants go on.
 */
export async function encryptionKeysSyncMaps(
  em: EntityManager,
  args: EncryptionKeysArgs,
  encryption: TenantDataEncryptionService | null,
): Promise<CommandResult> {
  if (!mapSyncEnabled()) return { output: { status: 'skipped', reason: 'encryption_disabled' }, ok: true }
  const tenants = await tenantsOf(em, args)
  if (!Array.isArray(tenants)) return tenants
  const declared = declaredMapsOfModules()
  const rows: Array<Record<string, unknown>> = []
  let unchanged = 0
  let ok = true
  for (const tenant of tenants) {
    try {
      const result = await em.transactional((tx) =>
        syncTenantEncryptionMaps(tx, encryption, {
          tenantId: tenant.tenantId,
          declared,
          dryRun: args.dryRun,
          reencrypt: args.reencrypt,
        }),
      )
      const changed =
        result.mapsAdded.length +
        result.fieldsAdded.length +
        Object.keys(result.rowsEncrypted).length +
        Object.keys(result.rowsUnsupported).length +
        result.inactive.length
      if (changed === 0) {
        unchanged += 1
        continue
      }
      rows.push({ ...label(tenant), result: args.dryRun ? 'would sync' : 'synced', ...result })
    } catch (error: unknown) {
      if (!(error instanceof MapSyncIncompleteError)) throw error
      ok = false
      rows.push({ ...label(tenant), result: 'incomplete', reason: error.reason, entityId: error.entityId })
    }
  }
  return {
    output: {
      status: ok ? 'ok' : 'attention',
      dryRun: args.dryRun,
      reencrypt: args.reencrypt,
      declaredMaps: declared.length,
      unchanged,
      tenants: rows,
    },
    ok,
  }
}

/** Runs one action; a key store that does not answer is a refusal, never a crash with a stack trace. */
export async function runEncryptionKeys(
  em: EntityManager,
  args: EncryptionKeysArgs,
  env: Env = process.env,
  encryption: TenantDataEncryptionService | null = null,
): Promise<CommandResult> {
  try {
    if (args.action === 'status') return await encryptionKeysStatus(em, args, env)
    if (args.action === 'import-derived') return await encryptionKeysImport(em, args, env)
    if (args.action === 'sync-maps') return await encryptionKeysSyncMaps(em, args, encryption)
    return await encryptionKeysVerify(em, args, env)
  } catch (error: unknown) {
    if (error instanceof KeyStoreUnreachableError)
      return refused('key_store_unreachable', { path: error.path, httpStatus: error.status })
    throw error
  }
}

/** The command's entry from the CLI: runs on the request container's `em`. */
export async function runEncryptionKeysIn(
  container: { resolve: (name: string) => unknown },
  args: EncryptionKeysArgs,
): Promise<CommandResult> {
  const encryption =
    args.action === 'sync-maps' ? (container.resolve('tenantEncryptionService') as TenantDataEncryptionService) : null
  return runEncryptionKeys(container.resolve('em') as EntityManager, args, process.env, encryption)
}
