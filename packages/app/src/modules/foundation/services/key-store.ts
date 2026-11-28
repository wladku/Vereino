// Vault client of the key store (key-store spec #740, DD-K02, DD-K05, DD-K11, DD-K13): the KV v2 calls the platform's
// `HashicorpVaultKmsService` cannot make — write a given key with check-and-set 0, delete every version of a key,
// list keys, check the token's capabilities and expiry. Used by the shell-only `foundation encryption-keys` commands
// and `club_core delete-club` step 5; never from a request. Every call has a timeout; a 5xx, a timeout or a network
// error throws `KeyStoreUnreachableError`, so callers fail closed. Keys and tokens never reach a log or an error.
import {
  grantsDelete,
  keyMetadataDir,
  listedKeyNames,
  parseHealth,
  parseKeyRead,
  readKeyStoreMode,
  tenantKeyPaths,
  type KeyRead,
  type KeyStoreMode,
  type VaultHealth,
} from '../lib/key-store'

export class KeyStoreUnreachableError extends Error {
  constructor(
    readonly path: string,
    readonly status: number | null,
  ) {
    super(`[internal] key store unreachable (${path}${status === null ? '' : `, HTTP ${String(status)}`})`)
  }
}

export type VaultKeyStoreOptions = {
  addr: string
  token: string
  kvPath?: string
  timeoutMs?: number
  fetchImpl?: typeof fetch
}

export type VaultKeyStore = {
  health(): Promise<VaultHealth>
  /** `auth/token/lookup-self`; `null` when the token cannot look itself up (403). */
  lookupSelf(): Promise<unknown>
  readKey(tenantId: string): Promise<KeyRead>
  /** Writes `key` only into an empty path (cas 0): `conflict` when any version exists. */
  createKey(tenantId: string, key: string): Promise<'created' | 'conflict' | 'denied'>
  /** Deletes the key's metadata, i.e. every version (DD-K05). */
  deleteKey(tenantId: string): Promise<'deleted' | 'denied'>
  canDelete(tenantId: string): Promise<boolean>
  /** Key names under the metadata directory; `null` when the token may not list. */
  listKeyNames(): Promise<string[] | null>
}

const DEFAULT_TIMEOUT_MS = 5_000

function pathsOf(kvPath: string | undefined, tenantId: string) {
  const paths = tenantKeyPaths(kvPath, tenantId)
  if (!paths) throw new Error('[internal] key store: malformed VAULT_KV_PATH or tenant id')
  return paths
}

export function vaultKeyStore(options: VaultKeyStoreOptions): VaultKeyStore {
  const addr = options.addr.trim().replace(/\/+$/, '')
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const fetchImpl = options.fetchImpl ?? fetch
  const kvPath = options.kvPath

  async function call(method: string, path: string, body?: unknown): Promise<{ status: number; json: unknown }> {
    let response: Response
    try {
      response = await fetchImpl(`${addr}/v1/${path}`, {
        method,
        headers: {
          'X-Vault-Token': options.token,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch {
      throw new KeyStoreUnreachableError(path, null)
    }
    if (response.status >= 500 && path !== 'sys/health') throw new KeyStoreUnreachableError(path, response.status)
    const text = await response.text().catch(() => '')
    let json: unknown = null
    try {
      json = text ? JSON.parse(text) : null
    } catch {
      json = null
    }
    return { status: response.status, json }
  }

  return {
    async health() {
      try {
        const { status } = await call('GET', 'sys/health')
        return parseHealth(status)
      } catch {
        return parseHealth(null)
      }
    },
    async lookupSelf() {
      const { status, json } = await call('GET', 'auth/token/lookup-self')
      return status === 200 ? json : null
    },
    async readKey(tenantId) {
      const { data } = pathsOf(kvPath, tenantId)
      const { status, json } = await call('GET', data)
      const read = parseKeyRead(status, json)
      if (!read) throw new KeyStoreUnreachableError(data, status)
      return read
    },
    async createKey(tenantId, key) {
      const { data } = pathsOf(kvPath, tenantId)
      const { status } = await call('POST', data, { data: { key }, options: { cas: 0 } })
      if (status === 200 || status === 204) return 'created'
      if (status === 400) return 'conflict'
      if (status === 403) return 'denied'
      throw new KeyStoreUnreachableError(data, status)
    },
    async deleteKey(tenantId) {
      const { metadata } = pathsOf(kvPath, tenantId)
      const { status } = await call('DELETE', metadata)
      if (status === 200 || status === 204 || status === 404) return 'deleted'
      if (status === 403) return 'denied'
      throw new KeyStoreUnreachableError(metadata, status)
    },
    async canDelete(tenantId) {
      const { metadata } = pathsOf(kvPath, tenantId)
      const { status, json } = await call('POST', 'sys/capabilities-self', { paths: [metadata] })
      return status === 200 && grantsDelete(json, metadata)
    },
    async listKeyNames() {
      const dir = keyMetadataDir(kvPath)
      if (!dir) throw new Error('[internal] key store: malformed VAULT_KV_PATH')
      const { status, json } = await call('LIST', dir)
      if (status === 404) return []
      return status === 200 ? listedKeyNames(json) : null
    },
  }
}

/** The key-store mode of this process (`VEREINO_KEY_STORE`); an invalid value is refused at boot (DD-K03). */
export function keyStoreModeOf(env: NodeJS.ProcessEnv = process.env): KeyStoreMode {
  return readKeyStoreMode(env.VEREINO_KEY_STORE) ?? 'derived'
}

export type ClubKeyDeletion =
  | { mode: 'derived' }
  | { mode: 'vault'; store: VaultKeyStore; tenantId: string }
  | { refusal: 'key_store_token_missing' | 'key_store_unreachable' }

/**
 * Step 5 of a club deletion, checked before step 1 (J-K02): in `vault` mode the operator token `VAULT_ADMIN_TOKEN`
 * must be given to this run, Vault must answer and the token must hold `delete` on the key's metadata — otherwise the
 * club is not deleted at all, so it never ends half-deleted with a surviving key. In `derived` mode there is no key
 * to destroy.
 */
export async function prepareClubKeyDeletion(
  tenantId: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<ClubKeyDeletion> {
  if (keyStoreModeOf(env) === 'derived') return { mode: 'derived' }
  const addr = (env.VAULT_ADDR ?? '').trim()
  const token = (env.VAULT_ADMIN_TOKEN ?? '').trim()
  if (!addr || !token) return { refusal: 'key_store_token_missing' }
  const store = vaultKeyStore({ addr, token, kvPath: env.VAULT_KV_PATH })
  if ((await store.health()) !== 'ready') return { refusal: 'key_store_unreachable' }
  try {
    if (!(await store.canDelete(tenantId))) return { refusal: 'key_store_token_missing' }
  } catch {
    return { refusal: 'key_store_unreachable' }
  }
  return { mode: 'vault', store, tenantId }
}

export type ClubKeyOutcome =
  | { encryptionKey: 'not stored (derived)' }
  | { encryptionKey: 'deleted'; fingerprint: string }
  | { encryptionKey: 'absent' }
  | { encryptionKey: 'failed'; reason: string }

/** Destroys the club's key (step 5, DD-K05, REQ-K03): every version of its KV entry; idempotent. */
export async function destroyClubKey(
  prepared: Exclude<ClubKeyDeletion, { refusal: string }>,
  fingerprint: (key: string) => string,
): Promise<ClubKeyOutcome> {
  if (prepared.mode === 'derived') return { encryptionKey: 'not stored (derived)' }
  try {
    const read = await prepared.store.readKey(prepared.tenantId)
    if (read.state === 'missing') return { encryptionKey: 'absent' }
    if ((await prepared.store.deleteKey(prepared.tenantId)) === 'denied') {
      return { encryptionKey: 'failed', reason: 'key_store_token_missing' }
    }
    if ((await prepared.store.readKey(prepared.tenantId)).state !== 'missing') {
      return { encryptionKey: 'failed', reason: 'key_still_readable' }
    }
    return read.state === 'stored'
      ? { encryptionKey: 'deleted', fingerprint: fingerprint(read.key) }
      : { encryptionKey: 'deleted', fingerprint: 'unreadable' }
  } catch {
    return { encryptionKey: 'failed', reason: 'key_store_unreachable' }
  }
}
