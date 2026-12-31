// Unit tests for the Vereino ephemeral-app runner (engineering standards S2.2, S13.1).
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import net from 'node:net'
import {
  DEFAULT_PORT,
  PORT_RANGE_SIZE,
  RESERVED_PORTS,
  findFreePort,
  isPortFree,
  runYarnAsync,
  oauthFakeEnv,
  isShard,
  DEFAULT_POSTGRES_IMAGE,
  DEFAULT_RYUK_IMAGE,
  POSTGRES_INIT_SQL,
  SEEDED_ADMIN,
  buildAppEnv,
  FIXED_ID_VARIABLES,
  fixedIdFrom,
  fixedIdsFromEnv,
  generateVapidPair,
  parseArgs,
  runEphemeral,
  SMOKE_CLI_COMMAND,
  runYarn,
  startApp,
  startDatabase,
  stopProcessTree,
  waitForReady,
  waitForSignal,
  wantsVault,
} from '../vereino-ephemeral.mjs'

test('parseArgs reads the mode and options', () => {
  assert.deepEqual(parseArgs(['test']), { mode: 'test', filter: null, shard: null, build: true, port: null })
  assert.deepEqual(parseArgs(['start', '--no-build', '--port', '6001', '--filter', 'ENG-TEST']), {
    mode: 'start',
    filter: 'ENG-TEST',
    shard: null,
    build: false,
    port: 6001,
  })
})

test('parseArgs rejects unknown modes and incomplete options', () => {
  assert.throws(() => parseArgs([]), /usage/)
  assert.throws(() => parseArgs(['run']), /usage/)
  assert.equal(parseArgs(['smoke', '--no-build']).mode, 'smoke')
  assert.throws(() => parseArgs(['test', '--filter']), /incomplete option: --filter/)
  assert.throws(() => parseArgs(['test', '--port', 'abc']), /incomplete option: --port/)
  assert.throws(() => parseArgs(['test', '--port']), /incomplete option: --port/)
  assert.equal(parseArgs(['test', '--shard', '2/3']).shard, '2/3')
  assert.throws(() => parseArgs(['test', '--shard']), /incomplete option: --shard/)
  assert.throws(() => parseArgs(['test', '--shard', '4/3']), /incomplete option: --shard/)
  assert.throws(() => parseArgs(['test', '--verbose']), /unknown or incomplete option: --verbose/)
})

test('isShard accepts i/n with 1 <= i <= n only', () => {
  assert.equal(isShard('1/1'), true)
  assert.equal(isShard('3/3'), true)
  assert.equal(isShard('0/3'), false)
  assert.equal(isShard('4/3'), false)
  assert.equal(isShard('1-3'), false)
  assert.equal(isShard(undefined), false)
})

test('buildAppEnv points the app at the database and pins test-only values', () => {
  const env = buildAppEnv({
    databaseUrl: 'postgres://db',
    port: 6001,
    stateDir: '/tmp/state',
    baseEnv: { KEEP: '1', NODE_ENV: 'development', AUTH_TOKEN_SECRET: 'exported-elsewhere' },
    secret: 'test-secret',
    library: { tenantId: 't-1', organizationId: 'o-1', raterSecret: 'r-1' },
    operator: { tenantId: 'ot-1', organizationId: 'oo-1' },
  })
  assert.equal(env.VEREINO_OPERATOR_TENANT_ID, 'ot-1')
  assert.equal(env.VEREINO_OPERATOR_ORGANIZATION_ID, 'oo-1')
  assert.equal(env.VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION, '1')
  assert.equal(env.VEREINO_PILOT_LAPSE_RULE, 'on')
  assert.equal(env.VEREINO_WEB_PUSH, 'on')
  assert.equal(env.VEREINO_WEB_PUSH_ALLOW_TEST_ENDPOINTS, '1')
  assert.equal(env.VEREINO_DUTIES, 'on')
  assert.equal(env.VEREINO_CALENDAR_FEEDS, 'on')
  assert.equal(env.VEREINO_INVITATION_REMINDERS, 'on')
  assert.equal(env.VEREINO_STYLE_REFRESH, 'all')
  assert.equal(Buffer.from(env.VEREINO_WEB_PUSH_VAPID_PUBLIC_KEY, 'base64url').length, 65)
  assert.equal(Buffer.from(env.VEREINO_WEB_PUSH_VAPID_PRIVATE_KEY, 'base64url').length, 32)
  assert.equal(env.VEREINO_OPERATOR_EMAIL, 'pilot-operator-copy@example.org')
  assert.equal(env.VEREINO_OPERATOR_CONTACT_EMAIL, 'pilot-contact@example.org')
  assert.equal(env.KEEP, '1')
  assert.equal(env.VEREINO_LIBRARY_TENANT_ID, 't-1')
  assert.equal(env.VEREINO_LIBRARY_ORGANIZATION_ID, 'o-1')
  assert.equal(env.VEREINO_LIBRARY_RATER_SECRET, 'r-1')
  assert.equal(env.NODE_ENV, 'production')
  assert.equal(env.PORT, '6001')
  assert.equal(env.BASE_URL, 'http://127.0.0.1:6001')
  assert.equal(env.DATABASE_URL, 'postgres://db')
  assert.equal(env.JWT_SECRET, 'test-secret')
  assert.equal(env.AUTH_TOKEN_SECRET, 'test-secret')
  assert.equal(env.OM_INIT_ADMIN_PASSWORD, SEEDED_ADMIN.password)
  assert.equal(env.OM_ENABLE_ENTERPRISE_MODULES, 'false')
  assert.equal(env.OM_PASSWORD_MIN_LENGTH, '12')
  assert.equal(env.OM_PASSWORD_REQUIRE_DIGIT, 'false')
  assert.equal(env.OM_PASSWORD_REQUIRE_UPPERCASE, 'false')
  assert.equal(env.OM_PASSWORD_REQUIRE_SPECIAL, 'false')
  assert.equal(env.OM_TEST_MODE, '1')
  assert.equal(env.OM_TEST_EMAIL_CAPTURE_PATH, path.join('/tmp/state', 'email-capture.jsonl'))
  assert.equal(env.NOTIFICATIONS_EMAIL_FROM, 'Vereino QA <no-reply@vereino.test>')
})

test('buildAppEnv defaults to the process environment and a random secret', () => {
  const env = buildAppEnv({ databaseUrl: 'postgres://db', port: 1, stateDir: '/tmp' })
  assert.equal(env.JWT_SECRET.length, 64)
  assert.equal(env.AUTH_TOKEN_SECRET, env.JWT_SECRET)
  assert.match(env.OM_INIT_SUPERADMIN_PASSWORD, /^qa-superadmin-[0-9a-f]{32}$/)
  assert.match(env.VEREINO_LIBRARY_TENANT_ID, /^[0-9a-f-]{36}$/)
  assert.equal(env.VEREINO_LIBRARY_RATER_SECRET.length, 64)
  assert.match(env.VEREINO_OPERATOR_TENANT_ID, /^[0-9a-f-]{36}$/)
  assert.match(env.VEREINO_OPERATOR_ORGANIZATION_ID, /^[0-9a-f-]{36}$/)
  assert.equal(env.PATH ?? env.Path, process.env.PATH ?? process.env.Path)
  assert.equal(env.VEREINO_OAUTH_GOOGLE_CLIENT_ID, process.env.VEREINO_OAUTH_GOOGLE_CLIENT_ID)
})

test('oauthFakeEnv configures test-only Google and Facebook clients on the fake port', () => {
  assert.deepEqual(oauthFakeEnv(40123), {
    VEREINO_QA_OAUTH_FAKE_PORT: '40123',
    VEREINO_OAUTH_GOOGLE_CLIENT_ID: 'vereino-qa-google-client',
    VEREINO_OAUTH_GOOGLE_CLIENT_SECRET: 'fake-qa-google-secret',
    VEREINO_OAUTH_GOOGLE_AUTHORIZATION_URL: 'http://127.0.0.1:40123/authorize',
    VEREINO_OAUTH_GOOGLE_TOKEN_URL: 'http://127.0.0.1:40123/token',
    VEREINO_OAUTH_FACEBOOK_CLIENT_ID: 'vereino-qa-facebook-client',
    VEREINO_OAUTH_FACEBOOK_CLIENT_SECRET: 'fake-qa-facebook-secret',
    VEREINO_OAUTH_FACEBOOK_AUTHORIZATION_URL: 'http://127.0.0.1:40123/facebook/dialog/oauth',
    VEREINO_OAUTH_FACEBOOK_TOKEN_URL: 'http://127.0.0.1:40123/facebook/oauth/access_token',
    VEREINO_OAUTH_FACEBOOK_USERINFO_URL: 'http://127.0.0.1:40123/facebook/me',
  })
})

test('buildAppEnv adds the Google fake when a fake port is given', () => {
  const env = buildAppEnv({
    databaseUrl: 'postgres://db',
    port: 1,
    stateDir: '/tmp',
    baseEnv: {},
    oauthFakePort: 40123,
  })
  assert.equal(env.VEREINO_OAUTH_GOOGLE_TOKEN_URL, 'http://127.0.0.1:40123/token')
  assert.equal(env.VEREINO_QA_OAUTH_FAKE_PORT, '40123')
  assert.equal(env.VEREINO_QA_OAUTH_FAKE_TARGET_FILE, undefined)
})

test('buildAppEnv names the relay target file when one is given (#1939)', () => {
  const env = buildAppEnv({
    databaseUrl: 'postgres://db',
    port: 1,
    stateDir: '/state',
    baseEnv: {},
    oauthFakePort: 40123,
    oauthFakeTargetFile: '/state/oauth-fake-target',
  })
  assert.equal(env.VEREINO_QA_OAUTH_FAKE_PORT, '40123')
  assert.equal(env.VEREINO_QA_OAUTH_FAKE_TARGET_FILE, '/state/oauth-fake-target')
})

function fakeTestcontainers(calls) {
  class GenericContainer {
    constructor(image) {
      calls.push(['image', image])
    }
    withEnvironment(env) {
      calls.push(['env', env])
      return this
    }
    withCopyContentToContainer(files) {
      calls.push(['copy', files])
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
    async start() {
      return {
        getHost: () => 'localhost',
        getMappedPort: () => 55432,
        stop: async () => {
          calls.push(['stop'])
        },
      }
    }
  }
  const Wait = { forLogMessage: (pattern, times) => ({ pattern, times }) }
  return { GenericContainer, Wait }
}

test('startDatabase starts PostgreSQL with the extensions and returns its URL', async () => {
  const calls = []
  const database = await startDatabase({ image: 'pg:test', testcontainers: fakeTestcontainers(calls), env: {} })
  assert.equal(database.databaseUrl, 'postgres://vereino:secret@localhost:55432/vereino_test')
  assert.deepEqual(calls[0], ['image', 'pg:test'])
  assert.equal(calls.find(([kind]) => kind === 'copy')[1][0].content, POSTGRES_INIT_SQL)
  assert.equal(calls.find(([kind]) => kind === 'wait')[1].times, 2)
  assert.deepEqual(calls.find(([kind]) => kind === 'labels')[1], {})
  await database.stop()
  assert.deepEqual(calls.at(-1), ['stop'])
})

test("startDatabase marks the container with the CI slot so the bot-job hook keeps other slots' databases (#1593)", async () => {
  const calls = []
  await startDatabase({ image: 'pg:test', testcontainers: fakeTestcontainers(calls), env: { CI_RUNNER_SLOT: '7' } })
  assert.deepEqual(calls.find(([kind]) => kind === 'labels')[1], { 'ci-runner.slot': '7' })
})

test('startDatabase starts PostgreSQL again when the shared rootless Docker hands out a taken host port (#1351)', async () => {
  const calls = []
  const testcontainers = fakeTestcontainers(calls)
  const start = testcontainers.GenericContainer.prototype.start
  let starts = 0
  testcontainers.GenericContainer.prototype.start = async function () {
    starts += 1
    if (starts === 1) {
      throw new Error(
        'driver failed programming external connectivity: listen tcp4 0.0.0.0:32796: bind: address already in use',
      )
    }
    return start.call(this)
  }
  const logs = []
  const database = await startDatabase({
    testcontainers,
    env: {},
    retry: { sleep: async () => {}, log: (line) => logs.push(line) },
  })
  assert.equal(starts, 2)
  assert.equal(database.databaseUrl, 'postgres://vereino:secret@localhost:55432/vereino_test')
  assert.match(logs[0], /PostgreSQL: host port taken/)
})

test('startDatabase defaults to the pgvector PostgreSQL 17 image', async () => {
  const calls = []
  await startDatabase({ testcontainers: fakeTestcontainers(calls), env: {} })
  assert.deepEqual(calls[0], ['image', DEFAULT_POSTGRES_IMAGE])
})

test('the database and Ryuk images are pinned by digest unless the caller names its own Ryuk image (#1238)', async () => {
  const digest = /^[a-z0-9./-]+:[a-z0-9.-]+@sha256:[0-9a-f]{64}$/
  assert.match(DEFAULT_POSTGRES_IMAGE, digest)
  assert.match(DEFAULT_RYUK_IMAGE, digest)
  assert.ok(DEFAULT_POSTGRES_IMAGE.startsWith('pgvector/pgvector:pg17-trixie@'))
  const env = {}
  await startDatabase({ testcontainers: fakeTestcontainers([]), env })
  assert.equal(env.RYUK_CONTAINER_IMAGE, DEFAULT_RYUK_IMAGE)
  const own = { RYUK_CONTAINER_IMAGE: 'mirror/ryuk@sha256:abc' }
  await startDatabase({ testcontainers: fakeTestcontainers([]), env: own })
  assert.equal(own.RYUK_CONTAINER_IMAGE, 'mirror/ryuk@sha256:abc')
})

test('startDatabase loads the testcontainers package by default', async (context) => {
  const calls = []
  const mocked = context.mock.module('testcontainers', { namedExports: fakeTestcontainers(calls) })
  try {
    const database = await startDatabase({ env: {} })
    assert.equal(database.databaseUrl, 'postgres://vereino:secret@localhost:55432/vereino_test')
  } finally {
    mocked.restore()
  }
})

test('runYarn returns the step status and treats a killed step as failed', () => {
  const seen = []
  const ok = runYarn(['initialize'], {
    env: { A: '1' },
    cwd: '/app',
    spawnSyncImpl: (command, args, options) => (seen.push([command, args, options.cwd]), { status: 0 }),
  })
  assert.equal(ok, 0)
  assert.deepEqual(seen, [['yarn', ['initialize'], '/app']])
  assert.equal(runYarn(['build'], { env: {}, spawnSyncImpl: () => ({ status: null }) }), 1)
  assert.equal(runYarn(['--version'], { env: process.env }), 0)
})

test('runYarnAsync resolves the step status without blocking, and treats a killed or failed spawn as 1 (#1939)', async () => {
  const seen = []
  const spawned = []
  const spawnImpl = (command, args, options) => {
    const child = new EventEmitter()
    seen.push([command, args, options.cwd, options.stdio])
    spawned.push(child)
    return child
  }
  const ok = runYarnAsync(['playwright', 'test'], { env: {}, cwd: '/app', spawnImpl })
  spawned[0].emit('exit', 0)
  assert.equal(await ok, 0)
  assert.deepEqual(seen, [['yarn', ['playwright', 'test'], '/app', 'inherit']])
  const killed = runYarnAsync(['x'], { env: {}, spawnImpl })
  spawned[1].emit('exit', null)
  assert.equal(await killed, 1)
  const failed = runYarnAsync(['x'], { env: {}, spawnImpl })
  spawned[2].emit('error', new Error('ENOENT'))
  assert.equal(await failed, 1)
  assert.equal(await runYarnAsync(['--version'], { env: process.env }), 0)
})

function fakeChild(pid = 4242) {
  const child = new EventEmitter()
  child.pid = pid
  return child
}

test('startApp starts yarn start and reports when it exits', () => {
  for (const platform of ['win32', 'linux']) {
    const child = fakeChild()
    let options
    const app = startApp({
      env: {},
      cwd: '/app',
      platform,
      spawnImpl: (_command, _args, opts) => ((options = opts), child),
    })
    assert.equal(options.detached, platform !== 'win32')
    assert.equal(app.hasExited(), false)
    child.emit('exit', 0)
    assert.equal(app.hasExited(), true)
  }
})

test('stopProcessTree kills the whole tree on Windows and the process group elsewhere', () => {
  const windows = []
  stopProcessTree(fakeChild(7), { platform: 'win32', spawnSyncImpl: (command, args) => windows.push([command, args]) })
  assert.deepEqual(windows, [['taskkill', ['/PID', '7', '/T', '/F']]])
  const signals = []
  stopProcessTree(fakeChild(8), { platform: 'linux', kill: (pid, signal) => signals.push([pid, signal]) })
  assert.deepEqual(signals, [[-8, 'SIGTERM']])
  stopProcessTree(fakeChild(9), {
    platform: 'linux',
    kill: () => {
      throw new Error('ESRCH')
    },
  })
})

test('stopProcessTree defaults to the current platform', () => {
  const calls = []
  stopProcessTree(fakeChild(10), { spawnSyncImpl: () => calls.push('taskkill'), kill: () => calls.push('kill') })
  assert.equal(calls.length, 1)
})

function response(status, json) {
  return { status, ok: status >= 200 && status < 300, json: async () => json }
}

function fakeFetch(answers) {
  let index = 0
  return async (url) => {
    const answer = answers[Math.min(index, answers.length - 1)]
    index += 1
    if (answer instanceof Error) throw answer
    return answer(url)
  }
}

test('waitForReady retries until the sign-in page and the seeded login work', async () => {
  const sleeps = []
  const fetchImpl = fakeFetch([
    () => response(503),
    () => response(200),
    () => response(401),
    () => response(200),
    () => response(200, { token: '' }),
    new Error('ECONNREFUSED'),
    () => response(200),
    () => response(200, { token: 'jwt' }),
  ])
  await waitForReady({
    baseUrl: 'http://app',
    hasExited: () => false,
    fetchImpl,
    sleep: async (ms) => sleeps.push(ms),
    intervalMs: 5,
  })
  assert.deepEqual(sleeps, [5, 5, 5, 5])
})

test('waitForReady fails when the app exits or the deadline passes', async () => {
  await assert.rejects(
    waitForReady({ baseUrl: 'http://app', hasExited: () => true, fetchImpl: fakeFetch([() => response(200)]) }),
    /exited before it became ready/,
  )
  let clock = 0
  await assert.rejects(
    waitForReady({
      baseUrl: 'http://app',
      hasExited: () => false,
      fetchImpl: fakeFetch([() => response(500)]),
      timeoutMs: 3000,
      sleep: async () => undefined,
      now: () => (clock += 1000),
    }),
    /not ready within 3s at http:\/\/app/,
  )
})

test('waitForReady uses the real timer and fetch by default', async () => {
  let clock = 0
  await assert.rejects(
    waitForReady({
      baseUrl: 'http://127.0.0.1:9',
      hasExited: () => false,
      intervalMs: 1,
      timeoutMs: 2,
      now: () => (clock += 1),
    }),
    /not ready within/,
  )
})

test('waitForSignal resolves on SIGINT or SIGTERM', async () => {
  const processRef = new EventEmitter()
  const waiting = waitForSignal(processRef)
  processRef.emit('SIGTERM')
  await waiting
  // The default listens on the real process; remove only the listeners it added.
  const before = { SIGINT: process.listeners('SIGINT'), SIGTERM: process.listeners('SIGTERM') }
  void waitForSignal()
  for (const signal of ['SIGINT', 'SIGTERM']) {
    const added = process.listeners(signal).filter((listener) => !before[signal].includes(listener))
    assert.equal(added.length, 1)
    for (const listener of added) process.removeListener(signal, listener)
  }
})

function fakeDeps(overrides = {}) {
  const calls = []
  const child = fakeChild()
  const deps = {
    calls,
    startDatabaseImpl: async ({ image }) => (
      calls.push(['db', image]),
      { databaseUrl: 'postgres://db', stop: async () => calls.push(['db-stop']) }
    ),
    runYarnImpl: (args, { env }) => (
      calls.push(['yarn', args.join(' '), env.BASE_URL, ...(env.VEREINO_SHARD ? [env.VEREINO_SHARD] : [])]),
      0
    ),
    startAppImpl: () => (calls.push(['app']), { child, hasExited: () => false }),
    waitForReadyImpl: async ({ baseUrl }) => calls.push(['ready', baseUrl]),
    stopImpl: (stopped) => calls.push(['app-stop', stopped.pid]),
    waitForSignalImpl: async () => calls.push(['signal']),
    findFreePortImpl: async () => (calls.push(['port']), DEFAULT_PORT),
    runYarnAsyncImpl: async (args, options) => deps.runYarnImpl(args, options),
    startOAuthFakeRelayImpl: async ({ targetFile }) => (
      calls.push(['relay', path.basename(targetFile)]),
      { port: 40123, stop: async () => calls.push(['relay-stop']) }
    ),
    startKeyStoreImpl: async () => (
      calls.push(['vault']),
      { env: { VEREINO_KEY_STORE: 'vault', VAULT_ADDR: 'http://vault' }, stop: async () => calls.push(['vault-stop']) }
    ),
    useVault: false,
    env: { KEEP: '1' },
    image: 'pg:test',
    stateDir: fs.mkdtempSync(`${process.env.TEMP ?? '/tmp'}/vereino-ephemeral-test-`),
    ...overrides,
  }
  return deps
}

test('runEphemeral test mode builds, starts, runs Playwright and cleans up', async () => {
  const deps = fakeDeps()
  const lines = []
  const code = await runEphemeral({
    argv: ['test', '--filter', 'ENG-TEST', '--shard', '2/3'],
    deps,
    log: (line) => lines.push(line),
  })
  assert.equal(code, 0)
  assert.deepEqual(deps.calls, [
    ['db', 'pg:test'],
    ['port'],
    ['relay', 'oauth-fake-target'],
    ['yarn', 'initialize', 'http://127.0.0.1:5001'],
    ['yarn', 'build', 'http://127.0.0.1:5001'],
    ['app'],
    ['ready', 'http://127.0.0.1:5001'],
    ['yarn', 'playwright install chromium', 'http://127.0.0.1:5001'],
    ['yarn', 'playwright test --config .ai/qa/tests/playwright.config.ts ENG-TEST', 'http://127.0.0.1:5001', '2/3'],
    ['app-stop', 4242],
    ['relay-stop'],
    ['db-stop'],
  ])
  assert.equal(fs.existsSync(deps.stateDir), false)
  assert.equal(lines.at(-1), '[ephemeral] stopped')
})

test('runEphemeral start mode skips the build on request and waits for a signal', async () => {
  const deps = fakeDeps()
  const code = await runEphemeral({ argv: ['start', '--no-build', '--port', '6001'], deps, log: () => undefined })
  assert.equal(code, 0)
  assert.deepEqual(
    deps.calls.map(([kind, detail]) => (kind === 'yarn' ? `yarn ${detail}` : kind)),
    ['db', 'yarn initialize', 'app', 'ready', 'signal', 'app-stop', 'db-stop'],
  )
})

test('runEphemeral smoke mode runs the CLI command after the build, serves once and stops (#1629)', async () => {
  const deps = fakeDeps()
  const lines = []
  const code = await runEphemeral({ argv: ['smoke'], deps, log: (line) => lines.push(line) })
  assert.equal(code, 0)
  assert.deepEqual(
    deps.calls.map(([kind, detail]) => (kind === 'yarn' ? `yarn ${detail}` : kind)),
    [
      'db',
      'port',
      'yarn initialize',
      'yarn build',
      'yarn mercato auth sync-role-acls',
      'app',
      'ready',
      'app-stop',
      'db-stop',
    ],
  )
  assert.ok(lines.includes('[ephemeral] smoke passed: the CLI commands ran and the server answered'))
})

test('runEphemeral smoke mode fails on the CLI command and never starts the app (#1629)', async () => {
  const deps = fakeDeps({
    runYarnImpl: (args) => (deps.calls.push(['yarn', args.join(' ')]), args[0] === 'mercato' ? 1 : 0),
  })
  await assert.rejects(
    runEphemeral({ argv: ['smoke', '--no-build'], deps, log: () => undefined }),
    /yarn mercato auth sync-role-acls failed/,
  )
  assert.deepEqual(
    deps.calls.map(([kind, detail]) => (kind === 'yarn' ? `yarn ${detail}` : kind)),
    ['db', 'port', 'yarn initialize', 'yarn mercato auth sync-role-acls', 'db-stop'],
  )
  assert.deepEqual(SMOKE_CLI_COMMAND, ['mercato', 'auth', 'sync-role-acls'])
})

test('runEphemeral returns the Playwright status without a filter', async () => {
  const deps = fakeDeps({
    runYarnImpl: (args) => (args[1] === 'test' ? (deps.calls.push(['pw', args.join(' ')]), 3) : 0),
  })
  assert.equal(await runEphemeral({ argv: ['test'], deps, log: () => undefined }), 3)
  assert.deepEqual(
    deps.calls.find(([kind]) => kind === 'pw'),
    ['pw', 'playwright test --config .ai/qa/tests/playwright.config.ts'],
  )
})

test('runEphemeral stops the app and the database when the browser install fails', async () => {
  const deps = fakeDeps({ runYarnImpl: (args) => (args[1] === 'install' ? 1 : 0) })
  await assert.rejects(
    runEphemeral({ argv: ['test'], deps, log: () => undefined }),
    /playwright install chromium failed/,
  )
  assert.deepEqual(deps.calls.slice(-3), [['app-stop', 4242], ['relay-stop'], ['db-stop']])
})

test('runEphemeral stops the database when a setup step fails', async () => {
  const deps = fakeDeps({ runYarnImpl: () => 1 })
  await assert.rejects(runEphemeral({ argv: ['test'], deps, log: () => undefined }), /yarn initialize failed/)
  assert.deepEqual(deps.calls, [
    ['db', 'pg:test'],
    ['port'],
    ['relay', 'oauth-fake-target'],
    ['relay-stop'],
    ['db-stop'],
  ])
})

test('wantsVault is on unless VEREINO_IT_KEY_STORE=derived', () => {
  assert.equal(wantsVault({}), true)
  assert.equal(wantsVault({ VEREINO_IT_KEY_STORE: 'vault' }), true)
  assert.equal(wantsVault({ VEREINO_IT_KEY_STORE: ' derived ' }), false)
  assert.equal(typeof wantsVault(), 'boolean')
})

test('buildAppEnv in vault mode drops every derived-key fallback and adds the key-store variables', () => {
  const env = buildAppEnv({
    databaseUrl: 'postgres://db',
    port: 6001,
    stateDir: '/tmp/state',
    baseEnv: { TENANT_DATA_ENCRYPTION_KEY: 'k', ALLOW_DERIVED_KMS_FALLBACK: 'true', VAULT_TOKEN: 'stale' },
    keyStoreEnv: { VEREINO_KEY_STORE: 'vault', VAULT_TOKEN: 'app' },
  })
  assert.equal(env.TENANT_DATA_ENCRYPTION_FALLBACK_KEY, '')
  assert.equal(env.TENANT_DATA_ENCRYPTION_KEY, '')
  assert.equal(env.ALLOW_DERIVED_KMS_FALLBACK, '')
  assert.equal(env.VEREINO_KEY_STORE, 'vault')
  assert.equal(env.VAULT_TOKEN, 'app')
})

test('runEphemeral starts the key store after the database and stops it before the database', async () => {
  const deps = fakeDeps({ useVault: true })
  let seen = null
  deps.runYarnImpl = (args, { env }) => {
    if (args[0] === 'initialize') seen = env
    return 0
  }
  assert.equal(await runEphemeral({ argv: ['start', '--no-build'], deps, log: () => undefined }), 0)
  assert.equal(seen.VEREINO_KEY_STORE, 'vault')
  assert.equal(seen.TENANT_DATA_ENCRYPTION_FALLBACK_KEY, '')
  assert.deepEqual(
    deps.calls.map(([kind]) => kind),
    ['db', 'vault', 'app', 'ready', 'signal', 'app-stop', 'vault-stop', 'db-stop'],
  )
})

test('runEphemeral stops the database when the key store fails to start', async () => {
  const deps = fakeDeps({
    useVault: true,
    startKeyStoreImpl: async () => {
      throw new Error('vault failed')
    },
  })
  await assert.rejects(runEphemeral({ argv: ['test'], deps, log: () => undefined }), /vault failed/)
  assert.deepEqual(deps.calls, [['db', 'pg:test'], ['db-stop']])
})

test('runEphemeral uses the default image, state directory and console', async () => {
  const deps = fakeDeps()
  delete deps.image
  delete deps.stateDir
  delete deps.useVault
  delete deps.env
  const original = console.log
  const lines = []
  console.log = (line) => lines.push(line)
  try {
    await runEphemeral({ argv: ['test'], deps })
  } finally {
    console.log = original
  }
  assert.equal(
    lines[0],
    `[ephemeral] starting PostgreSQL (${process.env.VEREINO_IT_POSTGRES_IMAGE ?? DEFAULT_POSTGRES_IMAGE})`,
  )
})

test('findFreePort starts at a random port of the range and wraps around past busy ones', async () => {
  const probed = []
  const busy = new Set([DEFAULT_PORT + PORT_RANGE_SIZE - 1, DEFAULT_PORT])
  const port = await findFreePort({
    random: () => (PORT_RANGE_SIZE - 1) / PORT_RANGE_SIZE,
    isFree: async (candidate) => (probed.push(candidate), !busy.has(candidate)),
  })
  assert.equal(port, DEFAULT_PORT + 1)
  assert.deepEqual(probed, [DEFAULT_PORT + PORT_RANGE_SIZE - 1, DEFAULT_PORT, DEFAULT_PORT + 1])
})

test('findFreePort skips the ports Next.js reserves', async () => {
  const probed = []
  const port = await findFreePort({
    random: () => (5060 - DEFAULT_PORT) / PORT_RANGE_SIZE,
    isFree: async (candidate) => (probed.push(candidate), true),
  })
  assert.equal(port, 5062)
  assert.deepEqual(probed, [5062])
  assert.deepEqual([...RESERVED_PORTS], [5060, 5061])
})

test('findFreePort never probes a reserved port, even when every other port is taken', async () => {
  const probed = []
  await assert.rejects(
    findFreePort({ random: () => 0, isFree: async (candidate) => (probed.push(candidate), false) }),
    /no free port/,
  )
  assert.equal(probed.length, PORT_RANGE_SIZE - RESERVED_PORTS.size)
  assert.equal(
    probed.some((candidate) => RESERVED_PORTS.has(candidate)),
    false,
  )
})

test('findFreePort fails when every port of the range is taken', async () => {
  await assert.rejects(
    findFreePort({ random: () => 0, isFree: async () => false }),
    /no free port between 5001 and 5999/,
  )
})

test('isPortFree tells a listening port from a free one', async () => {
  const server = net.createServer()
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  assert.equal(await isPortFree(port), false)
  await new Promise((resolve) => server.close(resolve))
  assert.equal(await isPortFree(port), true)
})

test('runEphemeral keeps an explicit --port and does not search for one', async () => {
  const deps = fakeDeps()
  await runEphemeral({ argv: ['start', '--port', '6001'], deps, log: () => undefined })
  assert.equal(
    deps.calls.some(([kind]) => kind === 'port'),
    false,
  )
  assert.equal(deps.calls.find(([kind]) => kind === 'yarn')[2], 'http://127.0.0.1:6001')
})

test('runEphemeral start mode without --port stays on the default port', async () => {
  const deps = fakeDeps()
  await runEphemeral({ argv: ['start', '--no-build'], deps, log: () => undefined })
  assert.equal(
    deps.calls.some(([kind]) => kind === 'port'),
    false,
  )
  assert.equal(deps.calls.find(([kind]) => kind === 'yarn')[2], 'http://127.0.0.1:5001')
})

test('generateVapidPair makes a P-256 pair in the browsers’ encoding (#1123)', () => {
  const pair = generateVapidPair()
  const point = Buffer.from(pair.publicKey, 'base64url')
  assert.equal(point.length, 65)
  assert.equal(point[0], 4)
  assert.equal(Buffer.from(pair.privateKey, 'base64url').length, 32)
})

const OPERATOR_TENANT = '0f6a3c2e-8b1d-4e5f-9a7b-1c2d3e4f5a6b'
const OPERATOR_ORG = '1a2b3c4d-5e6f-4a1b-8c2d-3e4f5a6b7c8d'
const ISOLATION_TENANT = '2b3c4d5e-6f7a-4b2c-9d3e-4f5a6b7c8d9e'

test('fixedIdFrom reads a UUID in lower case, null when unset or empty, and refuses anything else (#2129)', () => {
  assert.equal(fixedIdFrom({ X: ` ${OPERATOR_TENANT.toUpperCase()} ` }, 'X'), OPERATOR_TENANT)
  assert.equal(fixedIdFrom({}, 'X'), null)
  assert.equal(fixedIdFrom({ X: '  ' }, 'X'), null)
  assert.throws(
    () => fixedIdFrom({ X: 'club-a' }, 'X'),
    /^Error: X must be a UUID \(got "club-a"\); leave it unset for a random id$/,
  )
  assert.throws(() => fixedIdFrom({ X: `${OPERATOR_TENANT}0` }, 'X'), /X must be a UUID/)
})

test('fixedIdsFromEnv takes the ids that are set and draws random operator ids otherwise (#2129)', () => {
  let drawn = 0
  const random = () => `random-${String((drawn += 1))}`
  assert.deepEqual(fixedIdsFromEnv({}, { random }), {
    operator: { tenantId: 'random-1', organizationId: 'random-2' },
    isolationTenantId: null,
  })
  assert.deepEqual(
    fixedIdsFromEnv(
      {
        VEREINO_OPERATOR_TENANT_ID: OPERATOR_TENANT,
        VEREINO_OPERATOR_ORGANIZATION_ID: OPERATOR_ORG,
        VEREINO_IT_ISOLATION_TENANT_ID: ISOLATION_TENANT,
      },
      { random },
    ),
    { operator: { tenantId: OPERATOR_TENANT, organizationId: OPERATOR_ORG }, isolationTenantId: ISOLATION_TENANT },
  )
  assert.equal(drawn, 2)
  const defaults = fixedIdsFromEnv({ VEREINO_OPERATOR_ORGANIZATION_ID: OPERATOR_ORG })
  assert.match(defaults.operator.tenantId, /^[0-9a-f-]{36}$/)
  assert.equal(defaults.operator.organizationId, OPERATOR_ORG)
  assert.deepEqual(Object.values(FIXED_ID_VARIABLES), [
    'VEREINO_OPERATOR_TENANT_ID',
    'VEREINO_OPERATOR_ORGANIZATION_ID',
    'VEREINO_IT_ISOLATION_TENANT_ID',
  ])
  assert.equal(typeof fixedIdsFromEnv().operator.tenantId, 'string')
})

test('fixedIdsFromEnv refuses an invalid id and an isolation tenant equal to the operator tenant (#2129)', () => {
  assert.throws(
    () => fixedIdsFromEnv({ VEREINO_OPERATOR_TENANT_ID: 'nope' }),
    /VEREINO_OPERATOR_TENANT_ID must be a UUID/,
  )
  assert.throws(
    () => fixedIdsFromEnv({ VEREINO_OPERATOR_ORGANIZATION_ID: '123' }),
    /VEREINO_OPERATOR_ORGANIZATION_ID must be a UUID/,
  )
  assert.throws(
    () => fixedIdsFromEnv({ VEREINO_IT_ISOLATION_TENANT_ID: 'club-a' }),
    /VEREINO_IT_ISOLATION_TENANT_ID must be a UUID/,
  )
  assert.throws(
    () =>
      fixedIdsFromEnv({
        VEREINO_OPERATOR_TENANT_ID: OPERATOR_TENANT,
        VEREINO_IT_ISOLATION_TENANT_ID: OPERATOR_TENANT.toUpperCase(),
      }),
    /VEREINO_IT_ISOLATION_TENANT_ID must differ from VEREINO_OPERATOR_TENANT_ID/,
  )
})

test('buildAppEnv passes the isolation tenant on only when one is given (#2129)', () => {
  const base = { databaseUrl: 'postgres://db', port: 1, stateDir: '/tmp', baseEnv: {} }
  assert.equal('VEREINO_IT_ISOLATION_TENANT_ID' in buildAppEnv(base), false)
  assert.equal(
    buildAppEnv({ ...base, isolationTenantId: ISOLATION_TENANT }).VEREINO_IT_ISOLATION_TENANT_ID,
    ISOLATION_TENANT,
  )
})

test('runEphemeral hands the fixed ids to every step, and random operator ids without them (#2129)', async () => {
  const seen = []
  const capture = (deps) => {
    deps.runYarnImpl = (args, { env }) => (seen.push(env), 0)
    return deps
  }
  const fixed = capture(
    fakeDeps({
      env: {
        KEEP: '1',
        VEREINO_OPERATOR_TENANT_ID: OPERATOR_TENANT.toUpperCase(),
        VEREINO_OPERATOR_ORGANIZATION_ID: OPERATOR_ORG,
        VEREINO_IT_ISOLATION_TENANT_ID: ISOLATION_TENANT,
      },
    }),
  )
  assert.equal(await runEphemeral({ argv: ['test', '--no-build'], deps: fixed, log: () => undefined }), 0)
  for (const env of seen) {
    assert.equal(env.KEEP, '1')
    assert.equal(env.VEREINO_OPERATOR_TENANT_ID, OPERATOR_TENANT)
    assert.equal(env.VEREINO_OPERATOR_ORGANIZATION_ID, OPERATOR_ORG)
    assert.equal(env.VEREINO_IT_ISOLATION_TENANT_ID, ISOLATION_TENANT)
  }
  seen.length = 0
  assert.equal(
    await runEphemeral({ argv: ['start', '--no-build'], deps: capture(fakeDeps()), log: () => undefined }),
    0,
  )
  assert.match(seen[0].VEREINO_OPERATOR_TENANT_ID, /^[0-9a-f-]{36}$/)
  assert.match(seen[0].VEREINO_OPERATOR_ORGANIZATION_ID, /^[0-9a-f-]{36}$/)
  assert.equal('VEREINO_IT_ISOLATION_TENANT_ID' in seen[0], false)
})

test('runEphemeral stops on an invalid id before PostgreSQL starts (#2129)', async () => {
  const deps = fakeDeps({ env: { VEREINO_IT_ISOLATION_TENANT_ID: 'club-a' } })
  await assert.rejects(
    runEphemeral({ argv: ['test'], deps, log: () => undefined }),
    /VEREINO_IT_ISOLATION_TENANT_ID must be a UUID \(got "club-a"\)/,
  )
  assert.deepEqual(deps.calls, [])
})
