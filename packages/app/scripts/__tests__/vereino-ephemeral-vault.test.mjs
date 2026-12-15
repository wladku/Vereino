// Unit tests for the key store of the ephemeral app (key-store spec #740, *Integration Coverage*).
import assert from 'node:assert/strict'
import path from 'node:path'
import { test } from 'node:test'
import {
  TEST_PEPPER,
  VAULT_DIR,
  VAULT_POLICIES,
  setupVault,
  startKeyStore,
  startVault,
  vaultAppEnv,
  vaultCall,
  vaultImageFromDockerfile,
  waitForVaultActive,
} from '../vereino-ephemeral-vault.mjs'

test('vaultImageFromDockerfile reads the pinned image of docker/vault/Dockerfile', () => {
  assert.equal(
    vaultImageFromDockerfile('# c\nFROM hashicorp/vault:1.21@sha256:abc\nCOPY x y\n'),
    'hashicorp/vault:1.21@sha256:abc',
  )
  assert.throws(() => vaultImageFromDockerfile('# none'), /no FROM line/)
})

function fakeTestcontainers(calls) {
  class GenericContainer {
    constructor(image) {
      calls.push(['image', image])
    }
    withCopyFilesToContainer(files) {
      calls.push(['copy', files])
      return this
    }
    withEnvironment(env) {
      calls.push(['env', env])
      return this
    }
    withEntrypoint(entrypoint) {
      calls.push(['entrypoint', entrypoint])
      return this
    }
    withExposedPorts(port) {
      calls.push(['port', port])
      return this
    }
    withLabels(labels) {
      calls.push(['labels', labels])
      return this
    }
    withWaitStrategy(strategy) {
      calls.push(['wait', strategy])
      return this
    }
    withNetwork(network) {
      calls.push(['network', network])
      return this
    }
    withNetworkAliases(alias) {
      calls.push(['alias', alias])
      return this
    }
    async start() {
      return { getHost: () => 'localhost', getMappedPort: () => 58200, stop: async () => calls.push(['stop']) }
    }
  }
  return { GenericContainer, Wait: { forLogMessage: (pattern) => ({ pattern }) } }
}

test('startVault runs the production image, config and entry script and returns its address', async () => {
  const calls = []
  const vault = await startVault({
    testcontainers: fakeTestcontainers(calls),
    readFile: () => 'FROM hashicorp/vault:9@sha256:def\n',
    vaultDir: '/v',
    env: { CI_RUNNER_SLOT: '3' },
  })
  assert.equal(vault.addr, 'http://localhost:58200')
  assert.deepEqual(calls.find(([kind]) => kind === 'labels')[1], { 'ci-runner.slot': '3' })
  assert.deepEqual(calls[0], ['image', 'hashicorp/vault:9@sha256:def'])
  const copies = calls.find(([kind]) => kind === 'copy')[1]
  assert.deepEqual(
    copies.map((file) => file.target),
    ['/vault/config/vault.hcl', '/usr/local/bin/vereino-vault-entry.sh'],
  )
  assert.equal(copies[1].mode, 0o755)
  assert.deepEqual(calls.find(([kind]) => kind === 'entrypoint')[1], ['/usr/local/bin/vereino-vault-entry.sh'])
  assert.match('[vereino-vault] Vault is not initialised: run', calls.find(([kind]) => kind === 'wait')[1].pattern)
  assert.equal(
    calls.some(([kind]) => kind === 'network' || kind === 'alias'),
    false,
  )
  await vault.stop()
  assert.deepEqual(calls.at(-1), ['stop'])
})

test('startVault starts Vault again when the shared rootless Docker hands out a taken host port (#1351)', async () => {
  const calls = []
  const testcontainers = fakeTestcontainers(calls)
  const start = testcontainers.GenericContainer.prototype.start
  let starts = 0
  testcontainers.GenericContainer.prototype.start = async function () {
    starts += 1
    if (starts === 1)
      throw new Error('error while calling RootlessKit PortManager.AddPort(): bind: address already in use')
    return start.call(this)
  }
  const logs = []
  const vault = await startVault({
    testcontainers,
    readFile: () => 'FROM hashicorp/vault:9@sha256:def\n',
    vaultDir: '/v',
    retry: { sleep: async () => {}, log: (line) => logs.push(line) },
  })
  assert.equal(starts, 2)
  assert.equal(vault.addr, 'http://localhost:58200')
  assert.match(logs[0], /Vault: host port taken/)
})

test('startVault joins a given network under a given alias (the backup drill, #924)', async () => {
  const calls = []
  const network = { name: 'drill' }
  await startVault({
    testcontainers: fakeTestcontainers(calls),
    readFile: () => 'FROM hashicorp/vault:9@sha256:def\n',
    vaultDir: '/v',
    network,
    alias: 'vault',
  })
  assert.deepEqual(calls.find(([kind]) => kind === 'network')[1], network)
  assert.deepEqual(calls.find(([kind]) => kind === 'alias')[1], 'vault')
})

test('startVault reads the repository Dockerfile and loads testcontainers by default', async (context) => {
  const calls = []
  const mocked = context.mock.module('testcontainers', { namedExports: fakeTestcontainers(calls) })
  try {
    await startVault()
    assert.match(calls[0][1], /^hashicorp\/vault:[\d.]+@sha256:[0-9a-f]{64}$/)
    assert.equal(calls.find(([kind]) => kind === 'copy')[1][0].source, path.join(VAULT_DIR, 'vault.hcl'))
  } finally {
    mocked.restore()
  }
})

function response(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
  }
}

test('vaultCall sends the token and body and never puts a body in its error', async () => {
  const seen = []
  const fetchImpl = async (url, init) => (seen.push([url, init]), response(200, { ok: true }))
  assert.deepEqual(await vaultCall(fetchImpl, 'http://v', 'PUT', 'sys/x', { token: 't', body: { a: 1 } }), { ok: true })
  assert.equal(seen[0][0], 'http://v/v1/sys/x')
  assert.equal(seen[0][1].headers['X-Vault-Token'], 't')
  assert.equal(seen[0][1].body, '{"a":1}')
  assert.equal(await vaultCall(async () => response(204), 'http://v', 'GET', 'sys/y'), null)
  const noToken = []
  await vaultCall(async (url, init) => (noToken.push(init), response(204)), 'http://v', 'GET', 'sys/z')
  assert.equal(noToken[0].headers['X-Vault-Token'], undefined)
  assert.equal(noToken[0].body, undefined)
  await assert.rejects(
    vaultCall(async () => response(403, { secret: 's' }), 'http://v', 'GET', 'sys/q'),
    (error) => /answered 403/.test(error.message) && !error.message.includes('secret'),
  )
})

test('waitForVaultActive polls until the node answers 200, and gives up', async () => {
  const statuses = [null, 503, 200]
  let slept = 0
  await waitForVaultActive({
    addr: 'http://v',
    fetchImpl: async () => {
      const status = statuses.shift()
      if (status === null) throw new Error('refused')
      return response(status)
    },
    sleep: async () => {
      slept += 1
    },
  })
  assert.equal(slept, 2)
  await assert.rejects(
    waitForVaultActive({ addr: 'http://v', fetchImpl: async () => response(503), attempts: 2, sleep: async () => {} }),
    /did not become active/,
  )
})

test('waitForVaultActive waits on the real timer by default', async () => {
  let calls = 0
  await waitForVaultActive({ addr: 'http://v', fetchImpl: async () => response(calls++ === 0 ? 503 : 200) })
  assert.equal(calls, 2)
})

test('setupVault initialises, unseals, mounts KV v2, writes the policies and creates one token per policy', async () => {
  const seen = []
  const fetchImpl = async (url, init) => {
    const apiPath = url.replace('http://v/v1/', '')
    seen.push([init.method, apiPath, init.headers['X-Vault-Token'] ?? null])
    if (apiPath === 'sys/init') return response(200, { keys_base64: ['share'], root_token: 'root' })
    if (apiPath === 'auth/token/create') {
      return response(200, { auth: { client_token: `token-${JSON.parse(init.body).policies[0]}` } })
    }
    return response(204)
  }
  const secrets = await setupVault({
    addr: 'http://v',
    fetchImpl,
    readFile: (file) => `# ${path.basename(file)}`,
    wait: async () => seen.push(['wait']),
  })
  assert.deepEqual(secrets, {
    rootToken: 'root',
    unsealKey: 'share',
    appToken: 'token-vereino-app',
    snapshotToken: 'token-vereino-snapshot',
    adminToken: 'token-vereino-key-admin',
  })
  assert.deepEqual(seen.slice(0, 4), [
    ['PUT', 'sys/init', null],
    ['PUT', 'sys/unseal', null],
    ['wait'],
    ['POST', 'sys/mounts/secret', 'root'],
  ])
  assert.deepEqual(
    seen.filter(([, apiPath]) => String(apiPath).startsWith('sys/policies/acl/')).map(([, apiPath]) => apiPath),
    VAULT_POLICIES.map((name) => `sys/policies/acl/${name}`),
  )
})

test('setupVault reads the repository policies by default', async () => {
  const bodies = []
  const fetchImpl = async (url, init) => {
    if (url.endsWith('sys/init')) return response(200, { keys_base64: ['s'], root_token: 'r' })
    if (url.endsWith('auth/token/create')) return response(200, { auth: { client_token: 't' } })
    if (url.endsWith('sys/health')) return response(200)
    if (url.includes('sys/policies/acl/')) bodies.push(JSON.parse(init.body).policy)
    return response(204)
  }
  await setupVault({ addr: 'http://v', fetchImpl })
  assert.match(bodies[0], /secret\/data\/tenant_key_\*/)
})

test('vaultAppEnv sets vault mode, the pinned pepper and the test-only variables', () => {
  const env = vaultAppEnv({
    addr: 'http://v',
    secrets: { appToken: 'a', rootToken: 'r', unsealKey: 'u', adminToken: 'k', snapshotToken: 's' },
  })
  assert.equal(env.VEREINO_KEY_STORE, 'vault')
  assert.equal(env.VAULT_TOKEN, 'a')
  assert.equal(env.VAULT_KV_PATH, 'secret/data')
  assert.equal(env.VAULT_REQUEST_TIMEOUT_MS, '3000')
  assert.equal(env.LOOKUP_HASH_PEPPER, TEST_PEPPER)
  assert.equal(env.VEREINO_QA_VAULT_ROOT_TOKEN, 'r')
  assert.equal(env.VEREINO_QA_VAULT_ADMIN_TOKEN, 'k')
})

test('startKeyStore returns the environment and removes the container when the setup fails', async () => {
  const calls = []
  const started = await startKeyStore({
    startVaultImpl: async () => ({ addr: 'http://v', stop: async () => calls.push('stop') }),
    setupVaultImpl: async ({ addr }) => (
      calls.push(addr),
      { appToken: 'a', rootToken: 'r', unsealKey: 'u', adminToken: 'k', snapshotToken: 's' }
    ),
  })
  assert.equal(started.env.VAULT_ADDR, 'http://v')
  await started.stop()
  assert.deepEqual(calls, ['http://v', 'stop'])
  await assert.rejects(
    startKeyStore({
      startVaultImpl: async () => ({ addr: 'http://v', stop: async () => calls.push('stop-after-failure') }),
      setupVaultImpl: async () => {
        throw new Error('init failed')
      },
    }),
    /init failed/,
  )
  assert.equal(calls.at(-1), 'stop-after-failure')
})
