// The key store of the ephemeral app (key-store spec #740, *Integration Coverage*): a HashiCorp Vault container built
// like production — the image pinned in `docker/vault/Dockerfile`, its `vault.hcl` (Raft storage), its entry script and
// policies — initialised with one unseal share, KV v2 at `secret/`, the three policies and one token per policy. The
// app then runs with `VEREINO_KEY_STORE=vault` and no derived-key fallback, so every integration test runs with
// production's key configuration. The tests get the root token, the unseal share and the operator token through
// `VEREINO_QA_VAULT_*` (the app ignores them) to seal, rotate and delete keys. Test-only values, never real secrets.
import fs from 'node:fs'
import path from 'node:path'
import { ciSlotLabels, startWithPortRetry } from './vereino-container-start.mjs'
import { REPO_ROOT } from './vereino-paths.mjs'

export const VAULT_DIR = path.join(REPO_ROOT, 'docker', 'vault')
export const VAULT_POLICIES = ['vereino-app', 'vereino-snapshot', 'vereino-key-admin']
/** The lookup-hash pepper of the test runs: the old fallback key's value, as production pins it (DD-K04). */
export const TEST_PEPPER = 'vereino-ephemeral-fallback-key'

/** The `FROM` image of `docker/vault/Dockerfile` (tag and digest), so tests and production run the same Vault. */
export function vaultImageFromDockerfile(text) {
  const match = /^FROM\s+(\S+)/m.exec(text)
  if (!match) throw new Error('[internal] docker/vault/Dockerfile has no FROM line')
  return match[1]
}

/**
 * Starts a Vault container. `network` (a started Testcontainers network) with `alias` also puts it on that network
 * under that name, so other containers reach it at `http://<alias>:8200` (the backup drill, #924).
 */
export async function startVault({
  testcontainers,
  readFile = fs.readFileSync,
  vaultDir = VAULT_DIR,
  network = null,
  alias = null,
  retry = {},
  env = process.env,
} = {}) {
  const { GenericContainer, Wait } = testcontainers ?? (await import('testcontainers'))
  const image = vaultImageFromDockerfile(readFile(path.join(vaultDir, 'Dockerfile'), 'utf8'))
  let definition = new GenericContainer(image)
  if (network) definition = definition.withNetwork(network).withNetworkAliases(alias)
  definition = definition
    .withCopyFilesToContainer([
      // Explicit modes: a checkout with umask 077 would copy files the image's `vault` user cannot read.
      { source: path.join(vaultDir, 'vault.hcl'), target: '/vault/config/vault.hcl', mode: 0o644 },
      {
        source: path.join(vaultDir, 'vereino-vault-entry.sh'),
        target: '/usr/local/bin/vereino-vault-entry.sh',
        mode: 0o755,
      },
    ])
    .withEnvironment({
      VAULT_ADDR: 'http://127.0.0.1:8200',
      VAULT_API_ADDR: 'http://127.0.0.1:8200',
      VAULT_CLUSTER_ADDR: 'http://127.0.0.1:8201',
      SKIP_SETCAP: '1',
    })
    .withEntrypoint(['/usr/local/bin/vereino-vault-entry.sh'])
    .withExposedPorts(8200)
    .withLabels(ciSlotLabels(env))
    .withWaitStrategy(Wait.forLogMessage(/\[vereino-vault\] Vault is not initialised/))
  // A shared rootless Docker may hand out a host port the host already uses (#1351).
  const container = await startWithPortRetry(() => definition.start(), { ...retry, label: 'Vault' })
  const addr = `http://${container.getHost()}:${String(container.getMappedPort(8200))}`
  return { addr, stop: () => container.stop() }
}

/** One Vault API call; throws with the path and status (never a body, which may hold a key or token). */
export async function vaultCall(fetchImpl, addr, method, apiPath, { token, body } = {}) {
  const response = await fetchImpl(`${addr}/v1/${apiPath}`, {
    method,
    headers: { ...(token ? { 'X-Vault-Token': token } : {}), 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`[internal] Vault ${method} ${apiPath} answered ${String(response.status)}`)
  const text = await response.text()
  return text ? JSON.parse(text) : null
}

/** Polls `sys/health` until the node is unsealed and active (Raft elects itself leader shortly after unsealing). */
export async function waitForVaultActive({
  addr,
  fetchImpl = fetch,
  attempts = 60,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const response = await fetchImpl(`${addr}/v1/sys/health`).catch(() => null)
    if (response?.status === 200) return
    await sleep(500)
  }
  throw new Error('[internal] Vault did not become active')
}

/**
 * Initialises a fresh Vault like the runbook does (docs/ops/key-store.md steps 3–5) with one share: unseal, KV v2 at
 * `secret/`, the policies of `docker/vault/policies/`, `max_lease_ttl` 9600 h, and an orphan token per policy.
 */
export async function setupVault({
  addr,
  fetchImpl = fetch,
  readFile = fs.readFileSync,
  vaultDir = VAULT_DIR,
  wait = waitForVaultActive,
}) {
  const call = (method, apiPath, options) => vaultCall(fetchImpl, addr, method, apiPath, options)
  const init = await call('PUT', 'sys/init', { body: { secret_shares: 1, secret_threshold: 1 } })
  const unsealKey = init.keys_base64[0]
  const rootToken = init.root_token
  await call('PUT', 'sys/unseal', { body: { key: unsealKey } })
  await wait({ addr, fetchImpl })
  const token = rootToken
  await call('POST', 'sys/mounts/secret', { token, body: { type: 'kv', options: { version: '2' } } })
  for (const name of VAULT_POLICIES) {
    const policy = readFile(path.join(vaultDir, 'policies', `${name}.hcl`), 'utf8')
    await call('PUT', `sys/policies/acl/${name}`, { token, body: { policy } })
  }
  await call('POST', 'sys/auth/token/tune', { token, body: { max_lease_ttl: '9600h' } })
  const tokens = {}
  for (const name of VAULT_POLICIES) {
    const created = await call('POST', 'auth/token/create', {
      token,
      body: { policies: [name], ttl: '9600h', no_parent: true, display_name: name },
    })
    tokens[name] = created.auth.client_token
  }
  return {
    rootToken,
    unsealKey,
    appToken: tokens['vereino-app'],
    snapshotToken: tokens['vereino-snapshot'],
    adminToken: tokens['vereino-key-admin'],
  }
}

/** The variables of `vault` mode for the app, and the test-only `VEREINO_QA_VAULT_*` the specs use. */
export function vaultAppEnv({ addr, secrets }) {
  return {
    VEREINO_KEY_STORE: 'vault',
    VAULT_ADDR: addr,
    VAULT_TOKEN: secrets.appToken,
    VAULT_KV_PATH: 'secret/data',
    VAULT_REQUEST_TIMEOUT_MS: '3000',
    LOOKUP_HASH_PEPPER: TEST_PEPPER,
    VEREINO_QA_VAULT_ADDR: addr,
    VEREINO_QA_VAULT_ROOT_TOKEN: secrets.rootToken,
    VEREINO_QA_VAULT_UNSEAL_KEY: secrets.unsealKey,
    VEREINO_QA_VAULT_ADMIN_TOKEN: secrets.adminToken,
    VEREINO_QA_VAULT_SNAPSHOT_TOKEN: secrets.snapshotToken,
    VEREINO_QA_DERIVED_SECRET: TEST_PEPPER,
  }
}

/** Starts and initialises the key store; `env` goes on top of the app's environment, `stop` removes the container. */
export async function startKeyStore({ startVaultImpl = startVault, setupVaultImpl = setupVault } = {}) {
  const vault = await startVaultImpl()
  try {
    const secrets = await setupVaultImpl({ addr: vault.addr })
    return { env: vaultAppEnv({ addr: vault.addr, secrets }), stop: vault.stop }
  } catch (error) {
    await vault.stop()
    throw error
  }
}
