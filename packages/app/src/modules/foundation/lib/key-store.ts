// Key store of the tenants' data-encryption keys (key-store spec #740, `.ai/specs/2026-11-26-vereino-key-store-and-key-inventory.md`):
// the pure rules of the `foundation encryption-keys` commands, of `club_core delete-club` step 5 and of the fail-closed
// write guard (DD-K12). The I/O lives in `services/key-store.ts` (Vault HTTP API) and `services/encryption-keys.ts`.
//
// A tenant's DEK is a KV v2 entry `<mount>/data/tenant_key_<tenantId>` with the base64 key in field `key`, the layout of
// the platform's `HashicorpVaultKmsService`; its metadata path `<mount>/metadata/tenant_key_<tenantId>` deletes every
// version at once (DD-K05). Commands print fingerprints, never keys.
import { createHash } from 'node:crypto'

export type KeyStoreMode = 'derived' | 'vault'

/** `VEREINO_KEY_STORE`: unset or blank is `derived` (DD-K03); any other value than the two modes is invalid (`null`). */
export function readKeyStoreMode(value: string | undefined): KeyStoreMode | null {
  const mode = (value ?? '').trim() || 'derived'
  return mode === 'derived' || mode === 'vault' ? mode : null
}

/** The KV v2 data path the `vereino-app` policy grants (`VAULT_KV_PATH`, the platform's default). */
export const KV_DATA_PATH_DEFAULT = 'secret/data'
export const TENANT_KEY_PREFIX = 'tenant_key_'
/** `encryption-keys status` warns this many days before the app token expires (DD-K13). */
export const TOKEN_WARNING_DAYS = 30

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DAY_MS = 86_400_000

export function isTenantId(value: string): boolean {
  return UUID.test(value)
}

/** The KV v2 mount of a data path (`secret/data` → `secret`); `null` when the path does not end in `/data`. */
export function kvMount(kvPath: string | undefined): string | null {
  const path = (kvPath ?? '').trim().replace(/^\/+|\/+$/g, '') || KV_DATA_PATH_DEFAULT
  const match = /^(.+)\/data$/.exec(path)
  return match ? match[1] : null
}

export type TenantKeyPaths = { data: string; metadata: string }

/** The data and metadata paths of a tenant's DEK; `null` for a malformed KV path or a tenant id that is no UUID. */
export function tenantKeyPaths(kvPath: string | undefined, tenantId: string): TenantKeyPaths | null {
  const mount = kvMount(kvPath)
  if (!mount || !isTenantId(tenantId)) return null
  const name = `${TENANT_KEY_PREFIX}${tenantId.toLowerCase()}`
  return { data: `${mount}/data/${name}`, metadata: `${mount}/metadata/${name}` }
}

/** The metadata directory a LIST of every stored key reads (`secret/metadata/`). */
export function keyMetadataDir(kvPath: string | undefined): string | null {
  const mount = kvMount(kvPath)
  return mount ? `${mount}/metadata/` : null
}

/** The tenant id of a listed key name (`tenant_key_<uuid>`); `null` for any other entry. */
export function tenantIdOfKeyName(name: string): string | null {
  if (!name.startsWith(TENANT_KEY_PREFIX)) return null
  const id = name.slice(TENANT_KEY_PREFIX.length)
  return isTenantId(id) ? id.toLowerCase() : null
}

/** The platform's DEK fingerprint (`fingerprintDek` of `entities/cli.ts`): 12 hex characters of SHA-256 over the base64 key. */
export function keyFingerprint(key: string): string {
  return createHash('sha256').update(key).digest('hex').slice(0, 12)
}

/** Whether `value` is a base64 AES-256 key (32 bytes), the only shape the platform reads as a DEK. */
export function isDek(value: unknown): value is string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return false
  return Buffer.from(value, 'base64').length === 32
}

export type KeyRead =
  | { state: 'stored'; key: string; version: number | null }
  | { state: 'missing' }
  | { state: 'denied' }
  | { state: 'invalid' }

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

/**
 * The outcome of a KV v2 read of a DEK by HTTP status and body. A 404 (never written, or every version deleted) is
 * `missing`, 403 is `denied` (wrong token or policy), a body without a 32-byte key is `invalid`. A 5xx or any other
 * status is `null`: the key store did not answer, and the caller fails closed.
 */
export function parseKeyRead(status: number, body: unknown): KeyRead | null {
  if (status === 404) return { state: 'missing' }
  if (status === 403) return { state: 'denied' }
  if (status !== 200) return null
  const data = record(record(body)?.data)
  const key = record(data?.data)?.key
  if (!isDek(key)) return { state: 'invalid' }
  const version = record(data?.metadata)?.version
  return { state: 'stored', key, version: typeof version === 'number' ? version : null }
}

export type ImportDecision = 'import' | 'present' | 'conflict'

/**
 * What `import-derived` does with a tenant (DD-K02): import the derived key into an empty path, report `present` when
 * the stored key is the same bytes, and `conflict` for any other stored entry — it never overwrites a key.
 */
export function importDecision(derivedKey: string, stored: KeyRead): ImportDecision {
  if (stored.state === 'missing') return 'import'
  if (stored.state === 'stored' && stored.key === derivedKey) return 'present'
  return 'conflict'
}

export type VaultHealth = 'ready' | 'standby' | 'sealed' | 'uninitialized' | 'unreachable'

/** `GET /v1/sys/health` by status code (Vault's documented codes); `null` = no answer. */
export function parseHealth(status: number | null): VaultHealth {
  if (status === 200) return 'ready'
  if (status === 429) return 'standby'
  if (status === 501) return 'uninitialized'
  if (status === 503) return 'sealed'
  return 'unreachable'
}

export type TokenExpiry = { expiresAt: string | null; daysLeft: number | null; expiringSoon: boolean }

/**
 * The expiry of a token from `GET /v1/auth/token/lookup-self` (`data.expire_time`, null for a token without TTL).
 * `expiringSoon` once fewer than TOKEN_WARNING_DAYS days are left, or when the expiry cannot be read.
 */
export function tokenExpiry(body: unknown, now: Date): TokenExpiry {
  const raw = record(record(body)?.data)?.expire_time
  if (raw === null) return { expiresAt: null, daysLeft: null, expiringSoon: false }
  const at = typeof raw === 'string' ? new Date(raw) : null
  if (!at || Number.isNaN(at.getTime())) return { expiresAt: null, daysLeft: null, expiringSoon: true }
  const daysLeft = Math.floor((at.getTime() - now.getTime()) / DAY_MS)
  return { expiresAt: at.toISOString(), daysLeft, expiringSoon: daysLeft < TOKEN_WARNING_DAYS }
}

/** Whether a `POST /v1/sys/capabilities-self` answer grants `delete` (or `root`) on `path`. */
export function grantsDelete(body: unknown, path: string): boolean {
  const answer = record(body)
  const listed = answer?.[path] ?? answer?.capabilities
  return Array.isArray(listed) && (listed.includes('delete') || listed.includes('root'))
}

/** The key names of a KV v2 metadata LIST answer (`data.keys`); an empty list for any other body. */
export function listedKeyNames(body: unknown): string[] {
  const keys = record(record(body)?.data)?.keys
  return Array.isArray(keys) ? keys.filter((key): key is string => typeof key === 'string') : []
}

/** The tenant ids of stored keys that belong to no tenant row (`status` lists them as `orphan`, J-K02). */
export function orphanKeys(keyNames: readonly string[], tenantIds: ReadonlySet<string>): string[] {
  const orphans: string[] = []
  for (const name of keyNames) {
    const id = tenantIdOfKeyName(name)
    if (id && !tenantIds.has(id)) orphans.push(id)
  }
  return orphans.sort()
}

export type EncryptionKeysAction = 'status' | 'import-derived' | 'verify' | 'sync-maps'
export type EncryptionKeysTarget =
  { kind: 'all' } | { kind: 'club'; slug: string } | { kind: 'tenant'; tenantId: string }
export type EncryptionKeysArgs = {
  action: EncryptionKeysAction
  target: EncryptionKeysTarget
  dryRun: boolean
  /** `sync-maps --reencrypt` (#1433): encrypt the plain values of every declared field, not only of the added ones. */
  reencrypt: boolean
}

const ACTIONS: readonly EncryptionKeysAction[] = ['status', 'import-derived', 'verify', 'sync-maps']
const DRY_RUN_ACTIONS: readonly EncryptionKeysAction[] = ['import-derived', 'sync-maps']

/**
 * `encryption-keys <status|import-derived|verify|sync-maps> (--all | --club <slug> | --tenant <id>) [--dry-run]
 * [--reencrypt]`. Exactly one target; `--dry-run` only with `import-derived` and `sync-maps`, `--reencrypt` only with
 * `sync-maps`. An error names the first problem.
 */
export function parseEncryptionKeysArgs(argv: readonly string[]): EncryptionKeysArgs | { error: string } {
  const [action, ...rest] = argv
  if (!ACTIONS.includes(action as EncryptionKeysAction)) {
    return { error: action === undefined ? 'Missing action' : `Unknown action ${action}` }
  }
  const targets: EncryptionKeysTarget[] = []
  let dryRun = false
  let reencrypt = false
  for (let index = 0; index < rest.length; index += 1) {
    const argument = rest[index]
    const value = rest[index + 1]
    if (argument === '--all') targets.push({ kind: 'all' })
    else if (argument === '--dry-run') dryRun = true
    else if (argument === '--reencrypt') reencrypt = true
    else if (argument === '--club' || argument === '--tenant') {
      if (value === undefined || value.startsWith('--')) return { error: `${argument} needs a value` }
      index += 1
      if (argument === '--club') targets.push({ kind: 'club', slug: value })
      else if (isTenantId(value)) targets.push({ kind: 'tenant', tenantId: value.toLowerCase() })
      else return { error: '--tenant must be a tenant id (UUID)' }
    } else return { error: `Unknown option ${argument}` }
  }
  if (targets.length !== 1) return { error: 'Give exactly one of --all, --club <slug>, --tenant <id>' }
  if (dryRun && !DRY_RUN_ACTIONS.includes(action as EncryptionKeysAction)) {
    return { error: '--dry-run is accepted by import-derived and sync-maps only' }
  }
  if (reencrypt && action !== 'sync-maps') return { error: '--reencrypt is accepted by sync-maps only' }
  return { action: action as EncryptionKeysAction, target: targets[0], dryRun, reencrypt }
}

export type KeyStoreTenant = { tenantId: string; slug: string | null }

/** The tenants a target addresses, from the listing of every tenant (DD-K11); a `--tenant` id need not be listed. */
export function selectTenants(target: EncryptionKeysTarget, tenants: readonly KeyStoreTenant[]): KeyStoreTenant[] {
  if (target.kind === 'all') return [...tenants]
  if (target.kind === 'club') return tenants.filter((tenant) => tenant.slug === target.slug)
  const listed = tenants.find((tenant) => tenant.tenantId === target.tenantId)
  return [listed ?? { tenantId: target.tenantId, slug: null }]
}

export type ImportEnvProblem = 'vault_variables_set' | 'import_target_missing' | 'fallback_secret_missing'

/**
 * Why `import-derived` must not run in this environment (J-K01 step 3): its source must be the derived key, so
 * `VAULT_ADDR` / `VAULT_TOKEN` must be unset (otherwise the platform could hand back a Vault key), the target comes
 * only from `VEREINO_KEY_IMPORT_VAULT_ADDR` / `_TOKEN`, and the fallback secret must be there to derive from.
 */
export function importEnvProblem(env: Readonly<Record<string, string | undefined>>): ImportEnvProblem | null {
  const set = (name: string) => (env[name] ?? '').trim() !== ''
  if (set('VAULT_ADDR') || set('VAULT_TOKEN')) return 'vault_variables_set'
  if (!set('VEREINO_KEY_IMPORT_VAULT_ADDR') || !set('VEREINO_KEY_IMPORT_VAULT_TOKEN')) return 'import_target_missing'
  if (!set('TENANT_DATA_ENCRYPTION_FALLBACK_KEY') && !set('TENANT_DATA_ENCRYPTION_KEY'))
    return 'fallback_secret_missing'
  return null
}

export type FieldCheck = 'decrypts' | 'fails' | 'plaintext'

/**
 * One stored value of an encrypted column for `verify`: `null` for an empty value (nothing to check), `plaintext`
 * for a value that is no ciphertext envelope, else whether it opens under the tenant's key (`decrypt` returns `null`
 * when it does not; no key at all counts as `fails`).
 */
export function checkStoredValue(
  value: unknown,
  isCiphertext: (value: string) => boolean,
  decrypt: ((value: string) => string | null) | null,
): FieldCheck | null {
  if (value === null || value === undefined || value === '') return null
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  if (!isCiphertext(text) && !isSealedEmptyString(text)) return 'plaintext'
  return decrypt !== null && decrypt(text) !== null ? 'decrypts' : 'fails'
}

export type RowTally = { rows: number; decrypts: number; fails: number; plaintext: number }

/** Counts one row of an entity: it `fails` when any of its values fails, `plaintext` when any is plaintext, else `decrypts` once a value opened. */
export function tallyRow(tally: RowTally, checks: readonly (FieldCheck | null)[]): RowTally {
  const next = { ...tally, rows: tally.rows + 1 }
  if (checks.includes('fails')) next.fails += 1
  else if (checks.includes('plaintext')) next.plaintext += 1
  else if (checks.includes('decrypts')) next.decrypts += 1
  return next
}

/** A field of an encryption map with the change-set keys it may appear under (property and column names). */
export type GuardedField = { field: string; keys: readonly string[] }

const toSnake = (name: string) => name.replace(/([A-Z])/g, '_$1').toLowerCase()
const toCamel = (name: string) => name.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase())

/** The change-set keys of an encryption-map field: as written, camelCase, snake_case and its column, without duplicates. */
export function guardedKeys(field: string, column: string | undefined): string[] {
  return [...new Set([field, toCamel(field), toSnake(field), ...(column ? [column] : [])])]
}

/**
 * The own keys of an entity that are no mapped property but a snake_case or camelCase alias of one. Open Mercato 0.10.1
 * `ActionLogService.decryptEntries` copies `command_payload`, `snapshot_before`, … next to the decrypted properties of
 * a managed action log; the platform's encryption subscriber then finds the alias first, seals it and leaves the real
 * property plaintext, so the next flush of that entity would write the column unencrypted (#740, PR #916).
 */
export function strayAliasKeys(ownKeys: readonly string[], propertyNames: ReadonlySet<string>): string[] {
  return ownKeys.filter((key) => {
    if (propertyNames.has(key)) return false
    const camel = toCamel(key)
    const snake = toSnake(key)
    return (camel !== key && propertyNames.has(camel)) || (snake !== key && propertyNames.has(snake))
  })
}

/**
 * The platform's ciphertext of an empty string, `<iv>::<tag>:v1`: AES-GCM of no bytes has an empty ciphertext segment,
 * which `isEncryptedPayloadShape` (Open Mercato 0.10.1) does not accept as an envelope (#740, PR #916).
 */
export function isSealedEmptyString(value: unknown): boolean {
  if (typeof value !== 'string') return false
  const parts = value.split(':')
  return parts.length === 4 && parts[0] !== '' && parts[1] === '' && parts[2] !== '' && parts[3] === 'v1'
}

/**
 * The encrypted fields a flush is about to write unencrypted (DD-K12): every field of the entity's encryption map
 * whose value in the change set is set and is no ciphertext envelope. While the KMS is unavailable
 * (`encryptionActive` false) every set field counts, because the platform skipped encryption.
 */
export function unencryptedWrites(
  payload: Readonly<Record<string, unknown>>,
  fields: readonly GuardedField[],
  isCiphertext: (value: unknown) => boolean,
  encryptionActive: boolean,
): string[] {
  const found: string[] = []
  for (const { field, keys } of fields) {
    const key = keys.find((name) => Object.prototype.hasOwnProperty.call(payload, name))
    if (key === undefined) continue
    const value = payload[key]
    // An empty string holds no personal data (erasure clears names to ''), sealed or not.
    if (value === null || value === undefined || value === '') continue
    if (!encryptionActive || !(isCiphertext(value) || isSealedEmptyString(value))) found.push(field)
  }
  return found
}
