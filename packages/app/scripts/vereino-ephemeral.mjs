// Ephemeral app for integration and agent-browser tests (engineering standards S2.2, S13.1, ADR-003).
// The platform runner (`yarn test:integration:ephemeral`) only reports ready when the `customers` module
// answers, which this app does not enable, so Vereino runs its own thin runner on the same pieces:
// a Testcontainers PostgreSQL, a Testcontainers Vault (the key store, `vereino-ephemeral-vault.mjs`), `yarn initialize`,
// a production build and `yarn start`.
// Usage: node scripts/vereino-ephemeral.mjs test [--filter <text>] [--shard <i>/<n>] [--no-build] [--port <n>]
//        node scripts/vereino-ephemeral.mjs start [--no-build] [--port <n>]   (runs until Ctrl+C)
//        node scripts/vereino-ephemeral.mjs smoke [--no-build] [--port <n>]
// `smoke` (#1629, `yarn test:cli-smoke:vereino`) proves that the CLI loads every module's registry: `yarn initialize`,
// `yarn mercato auth sync-role-acls`, then `yarn start` (`mercato server start`) until it serves, and stops. The
// `enterprise-overlay` CI job runs it on the overlay shape; a private overlay CI can call the same script.
// Without --port, `test` takes a free port from 5001–5999 (never Next's reserved 5060/5061), so several worktrees can
// run their tests at once; `start` stays on 5001. `--shard i/n` lets CI split the suite over several jobs, each with
// its own database and build: it sets VEREINO_SHARD, and the Playwright config runs that shard of a duration-balanced
// plan (`vereino-shard-plan.mjs`, #1009) instead of Playwright's count-based `--shard`.
//
// Ids known before the app starts (#2129), so an overlaid package can prepare configuration that names them (a licence
// for a tenant, say). Each is optional; unset or empty, the run draws a random id as before:
//   VEREINO_OPERATOR_TENANT_ID, VEREINO_OPERATOR_ORGANIZATION_ID  the pilot register's operator scope (read by the app)
//   VEREINO_IT_ISOLATION_TENANT_ID  the tenant of the cross-club isolation guard's first club (ISSUE-628); read only by
//                                   this runner and the guard's fixture (`.ai/qa/tests/_fixtures/isolation/seed.ts`)
// A value that is not a UUID, or an isolation tenant equal to the operator tenant, stops the run before PostgreSQL starts.
import { spawn, spawnSync } from 'node:child_process'
import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ciSlotLabels, startWithPortRetry } from './vereino-container-start.mjs'
import { startKeyStore } from './vereino-ephemeral-vault.mjs'
import { OAUTH_FAKE_TARGET_FILE_ENV, startOAuthFakeRelay } from './vereino-oauth-fake-relay.mjs'
import { APP_ROOT } from './vereino-paths.mjs'
import { SHARD_ENV } from './vereino-shard-plan.mjs'

// Images are pinned by digest: on the self-hosted runners every job shares one Docker daemon, so a tag another job
// re-tagged would otherwise be used (#1238). The PostgreSQL digest is the one deploy/vps/compose.yml runs; Renovate does
// not read this file, so move both together.
export const DEFAULT_POSTGRES_IMAGE =
  'pgvector/pgvector:pg17-trixie@sha256:89947206f52eac3a9df9b663df7e76987cbdc623be6576b3a524953d568700d7'
/** Testcontainers' Ryuk (it holds the Docker socket), at the version testcontainers 12 asks for. */
export const DEFAULT_RYUK_IMAGE =
  'testcontainers/ryuk:0.14.0@sha256:7c1a8a9a47c780ed0f983770a662f80deb115d95cce3e2daa3d12115b8cd28f0'
export const DEFAULT_PORT = 5001
/** Ports tried when no --port is given: DEFAULT_PORT and the next PORT_RANGE_SIZE - 1. */
export const PORT_RANGE_SIZE = 999
/** Ports of that range Next.js refuses to start on (`KNOWN_RESERVED_PORTS` in `next/dist/lib/helpers/get-reserved-port.js`: SIP). */
export const RESERVED_PORTS = new Set([5060, 5061])
// Accounts seeded by `yarn initialize` for tests; the passwords are pinned below (test-only). Since Open Mercato 0.11.0
// `initialize` checks a pinned password against the password policy (12 characters here, see below; #1930).
export const SEEDED_ADMIN = { email: 'admin@acme.com', password: 'qa-placeholder-admin' }
export const POSTGRES_INIT_SQL = [
  'CREATE EXTENSION IF NOT EXISTS vector;',
  'CREATE EXTENSION IF NOT EXISTS pgcrypto;',
  '\\connect template1',
  'CREATE EXTENSION IF NOT EXISTS vector;',
  'CREATE EXTENSION IF NOT EXISTS pgcrypto;',
  '',
].join('\n')
const PLAYWRIGHT_CONFIG = '.ai/qa/tests/playwright.config.ts'
const MODES = new Set(['test', 'start', 'smoke'])
/** The CLI command the `smoke` mode runs between `yarn initialize` and `yarn start` (#1629). */
export const SMOKE_CLI_COMMAND = ['mercato', 'auth', 'sync-role-acls']

export function parseArgs(argv) {
  const [mode, ...rest] = argv
  if (!MODES.has(mode)) throw new Error('usage: vereino-ephemeral.mjs <test|start|smoke> [options]')
  const options = { mode, filter: null, shard: null, build: true, port: null }
  for (let index = 0; index < rest.length; index += 1) {
    const argument = rest[index]
    if (argument === '--no-build') options.build = false
    else if (argument === '--filter' && rest[index + 1]) options.filter = rest[(index += 1)]
    else if (argument === '--shard' && isShard(rest[index + 1])) options.shard = rest[(index += 1)]
    else if (argument === '--port' && /^\d+$/.test(rest[index + 1] ?? '')) options.port = Number(rest[(index += 1)])
    else throw new Error(`unknown or incomplete option: ${argument}`)
  }
  return options
}

/** Whether `value` is a Playwright shard `i/n` with 1 <= i <= n. */
export function isShard(value) {
  const match = /^(\d+)\/(\d+)$/.exec(value ?? '')
  return match !== null && Number(match[1]) >= 1 && Number(match[1]) <= Number(match[2])
}

/** Whether nothing listens on `port` of 127.0.0.1 (the app binds there). */
export function isPortFree(port, { createServer = net.createServer } = {}) {
  return new Promise((resolve) => {
    const server = createServer()
    server.once('error', () => resolve(false))
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)))
  })
}

/**
 * A free port in DEFAULT_PORT … DEFAULT_PORT + PORT_RANGE_SIZE - 1. The search starts at a random port of the range
 * and wraps around, so runs started at the same moment in different worktrees rarely pick the same one. It never
 * returns one of RESERVED_PORTS.
 */
export async function findFreePort({ isFree = isPortFree, random = Math.random } = {}) {
  const offset = Math.floor(random() * PORT_RANGE_SIZE)
  for (let step = 0; step < PORT_RANGE_SIZE; step += 1) {
    const port = DEFAULT_PORT + ((offset + step) % PORT_RANGE_SIZE)
    if (RESERVED_PORTS.has(port)) continue
    if (await isFree(port)) return port
  }
  throw new Error(
    `[internal] no free port between ${String(DEFAULT_PORT)} and ${String(DEFAULT_PORT + PORT_RANGE_SIZE - 1)}`,
  )
}

/**
 * Social sign-in in test runs (#566, #567, spec *Integration Coverage*): test-only Google and Facebook clients whose
 * endpoints point at `VEREINO_QA_OAUTH_FAKE_PORT`, where the runner's relay (`vereino-oauth-fake-relay.mjs`, #1939)
 * forwards to the OAuth fake a spec starts and registers in `targetFile`
 * (`.ai/qa/tests/foundation/identity/_fixtures/`); the fake serves Facebook under `/facebook/`.
 */
export function oauthFakeEnv(port, targetFile = null) {
  const base = `http://127.0.0.1:${String(port)}`
  return {
    VEREINO_QA_OAUTH_FAKE_PORT: String(port),
    ...(targetFile === null ? {} : { [OAUTH_FAKE_TARGET_FILE_ENV]: targetFile }),
    VEREINO_OAUTH_GOOGLE_CLIENT_ID: 'vereino-qa-google-client',
    VEREINO_OAUTH_GOOGLE_CLIENT_SECRET: 'fake-qa-google-secret',
    VEREINO_OAUTH_GOOGLE_AUTHORIZATION_URL: `${base}/authorize`,
    VEREINO_OAUTH_GOOGLE_TOKEN_URL: `${base}/token`,
    VEREINO_OAUTH_FACEBOOK_CLIENT_ID: 'vereino-qa-facebook-client',
    VEREINO_OAUTH_FACEBOOK_CLIENT_SECRET: 'fake-qa-facebook-secret',
    VEREINO_OAUTH_FACEBOOK_AUTHORIZATION_URL: `${base}/facebook/dialog/oauth`,
    VEREINO_OAUTH_FACEBOOK_TOKEN_URL: `${base}/facebook/oauth/access_token`,
    VEREINO_OAUTH_FACEBOOK_USERINFO_URL: `${base}/facebook/me`,
  }
}

/**
 * The key store of a run (key-store spec #740): Vault, like production, unless `VEREINO_IT_KEY_STORE=derived` asks
 * for the old derived keys (a local fallback when Docker cannot run the Vault image; CI never sets it).
 */
export function wantsVault(env = process.env) {
  return (env.VEREINO_IT_KEY_STORE ?? '').trim() !== 'derived'
}

/** The variables of the ids a run may fix in advance (#2129); see the header of this file. */
export const FIXED_ID_VARIABLES = {
  operatorTenantId: 'VEREINO_OPERATOR_TENANT_ID',
  operatorOrganizationId: 'VEREINO_OPERATOR_ORGANIZATION_ID',
  isolationTenantId: 'VEREINO_IT_ISOLATION_TENANT_ID',
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The UUID in `env[name]` (lower case), null when unset or empty; throws a clear message for anything else. */
export function fixedIdFrom(env, name) {
  const value = (env[name] ?? '').trim()
  if (value === '') return null
  if (!UUID.test(value)) {
    throw new Error(`${name} must be a UUID (got "${value}"); leave it unset for a random id`)
  }
  return value.toLowerCase()
}

/**
 * The operator scope and the isolation guard's first tenant of a run (#2129): the ids from the environment where set,
 * otherwise random operator ids and no isolation tenant (the guard's fixture then lets the platform choose one).
 */
export function fixedIdsFromEnv(env = process.env, { random = randomUUID } = {}) {
  const operatorTenantId = fixedIdFrom(env, FIXED_ID_VARIABLES.operatorTenantId)
  const operatorOrganizationId = fixedIdFrom(env, FIXED_ID_VARIABLES.operatorOrganizationId)
  const isolationTenantId = fixedIdFrom(env, FIXED_ID_VARIABLES.isolationTenantId)
  if (isolationTenantId !== null && isolationTenantId === operatorTenantId) {
    throw new Error(
      `${FIXED_ID_VARIABLES.isolationTenantId} must differ from ${FIXED_ID_VARIABLES.operatorTenantId}: a club cannot live in the operator tenant`,
    )
  }
  return {
    operator: { tenantId: operatorTenantId ?? random(), organizationId: operatorOrganizationId ?? random() },
    isolationTenantId,
  }
}

// Environment of the ephemeral app: test-only values, never real secrets. With `keyStoreEnv` (the Vault variables of
// `vereino-ephemeral-vault.mjs`) the app runs in `vault` mode without a derived-key fallback, as production does.
/**
 * A VAPID key pair for this run (web push spec, #1123): the public key as the uncompressed P-256 point (65 bytes) and
 * the private scalar (32 bytes), both base64url, as `web-push` and the browsers take them.
 */
export function generateVapidPair() {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  const jwk = privateKey.export({ format: 'jwk' })
  const point = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')])
  return { publicKey: point.toString('base64url'), privateKey: jwk.d }
}

export function buildAppEnv({
  databaseUrl,
  port,
  stateDir,
  baseEnv = process.env,
  secret = randomBytes(32).toString('hex'),
  superadminPassword = `qa-superadmin-${randomBytes(16).toString('hex')}`,
  oauthFakePort = null,
  oauthFakeTargetFile = null,
  keyStoreEnv = null,
  library = {
    tenantId: randomUUID(),
    organizationId: randomUUID(),
    raterSecret: randomBytes(32).toString('hex'),
  },
  operator = { tenantId: randomUUID(), organizationId: randomUUID() },
  isolationTenantId = null,
  vapid = generateVapidPair(),
}) {
  const baseUrl = `http://127.0.0.1:${String(port)}`
  const env = {
    ...baseEnv,
    ...(oauthFakePort === null ? {} : oauthFakeEnv(oauthFakePort, oauthFakeTargetFile)),
    NODE_ENV: 'production',
    PORT: String(port),
    DATABASE_URL: databaseUrl,
    BASE_URL: baseUrl,
    APP_URL: baseUrl,
    NEXT_PUBLIC_APP_URL: baseUrl,
    PLATFORM_PORTAL_BASE_URL: baseUrl,
    JWT_SECRET: secret,
    // The token-hash secret (#1303): `hashAuthToken` takes `AUTH_TOKEN_SECRET` before `AUTH_SECRET`, `NEXTAUTH_SECRET`
    // and `JWT_SECRET`. The app also loads `packages/app/.env`, whose `AUTH_SECRET` would outrank `JWT_SECRET` there
    // while the Playwright process (no `.env`) hashes with `JWT_SECRET`; set here, dotenv never overrides it, so the
    // app and the fixtures hash tokens alike (lesson `local-env-auth-secret-breaks-token-hash-lookups`).
    AUTH_TOKEN_SECRET: secret,
    CACHE_STRATEGY: 'sqlite',
    CACHE_SQLITE_PATH: path.join(stateDir, 'cache.sqlite'),
    QUEUE_STRATEGY: 'local',
    OM_INIT_ADMIN_PASSWORD: SEEDED_ADMIN.password,
    // Production `mercato init` (Open Mercato 0.10) refuses a missing or placeholder superadmin password (#498); the
    // platform test helpers sign the superadmin in with this same variable.
    OM_INIT_SUPERADMIN_PASSWORD: superadminPassword,
    OM_INIT_EMPLOYEE_PASSWORD: SEEDED_ADMIN.password,
    OM_INTEGRATION_TEST: 'true',
    OM_TEST_MODE: '1',
    // `OM_TEST_MODE` captures every e-mail instead of sending it (foundation III DD-M15, S12.6 as amended by DD-M17);
    // the capture lives with this run's state and the tests read it from the same variable.
    OM_TEST_EMAIL_CAPTURE_PATH: path.join(stateDir, 'email-capture.jsonl'),
    NOTIFICATIONS_EMAIL_FROM: 'Vereino QA <no-reply@vereino.test>',
    OM_TEST_AUTH_RATE_LIMIT_MODE: 'opt-in',
    // Since Open Mercato 0.11.0 `OM_INTEGRATION_TEST` switches the platform limiter off only outside a production build,
    // and the runner starts one: the switch keeps it off as before (#1930), so a suite's thousands of calls are not
    // refused. The foundation's own limiter still answers a request with `x-om-test-rate-limit: on` (ISSUE-738).
    RATE_LIMIT_ENABLED: 'false',
    OM_ENABLE_ENTERPRISE_MODULES: 'false',
    // The production password policy (docs/ops/deploy.md → *Password policy*, #747), so the password check of #779 and
    // the forms that state it are tested as production runs them.
    OM_PASSWORD_MIN_LENGTH: '12',
    OM_PASSWORD_REQUIRE_DIGIT: 'false',
    OM_PASSWORD_REQUIRE_UPPERCASE: 'false',
    OM_PASSWORD_REQUIRE_SPECIAL: 'false',
    OM_EVENTS_SINGLE_DELIVERY: 'false',
    AUTO_SPAWN_SCHEDULER: 'false',
    DEMO_MODE: 'false',
    // The club `/` leads a guest to (#485); the test of the home route publishes a club under this slug.
    VEREINO_HOME_CLUB_SLUG: 'qa-home-club',
    // The staff idle timeout (ENG-Q-12, #737) above the 45-minute token cache of the platform's `getAuthToken`, so a cached
    // staff token outlives no session; TEST-737 checks the timeout the server reports, production keeps 30.
    VEREINO_STAFF_IDLE_MINUTES: '60',
    // The shared outline library (training outlines spec DD-O10, #685): ids the tests create the library tenant under
    // with `training library-init`, and a test-only rater secret.
    VEREINO_LIBRARY_TENANT_ID: library.tenantId,
    VEREINO_LIBRARY_ORGANIZATION_ID: library.organizationId,
    VEREINO_LIBRARY_RATER_SECRET: library.raterSecret,
    // The pilot register's operator scope (pilot register spec DD-PR01, #993): ids the tests create the operator tenant
    // under with `pilot_register init-operator-scope`; the switch lets counted rows act on this non-production run.
    VEREINO_OPERATOR_TENANT_ID: operator.tenantId,
    VEREINO_OPERATOR_ORGANIZATION_ID: operator.organizationId,
    VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION: '1',
    // The isolation guard's first tenant (#2129), normalized; only the guard's fixture reads it, never the app.
    ...(isolationTenantId === null ? {} : { [FIXED_ID_VARIABLES.isolationTenantId]: isolationTenantId }),
    // The lapse rule's switch (#1027) is on for the app, so its guards are exercised; it acts only on a club with a
    // stored lapse stage, which only TEST-PR09 creates (the fixtures' `pilot_register daily` runs it off by default).
    VEREINO_PILOT_LAPSE_RULE: 'on',
    // The pilot reminders' operator copy and the contact clubs see (#995); TEST-PR06 checks both.
    VEREINO_OPERATOR_EMAIL: 'pilot-operator-copy@example.org',
    VEREINO_OPERATOR_CONTACT_EMAIL: 'pilot-contact@example.org',
    // Push (web push spec, #1123): on, with this run's VAPID pair; the tests' push-service stub listens on a loopback
    // address over plain http, which only the test switch admits (the boot check refuses it on a deployed host).
    VEREINO_WEB_PUSH: 'on',
    VEREINO_WEB_PUSH_VAPID_PUBLIC_KEY: vapid.publicKey,
    VEREINO_WEB_PUSH_VAPID_PRIVATE_KEY: vapid.privateKey,
    VEREINO_WEB_PUSH_ALLOW_TEST_ENDPOINTS: '1',
    // Volunteer duties (#1263, Q-VD04): on, so the duties tests can switch a club on; ISSUE-1263 checks the off state
    // on a second app process started without it.
    VEREINO_DUTIES: 'on',
    // Calendar subscription feed (#1827, DD-CF08): on, so the feed tests and the profile section run; the off state is
    // checked on a second app process started without it.
    VEREINO_CALENDAR_FEEDS: 'on',
    // The reminder to families who have not joined (#1848): on, as on staging; TEST-FI07 also runs it switched off.
    VEREINO_INVITATION_REMINDERS: 'on',
    // The new app style (#2162, DD-VS08): every spec runs against the new look from phase 1 on, as staging does;
    // TEST-VS04 checks the off state on a second app process started without it. Production stays off.
    VEREINO_STYLE_REFRESH: 'all',
    TENANT_DATA_ENCRYPTION_FALLBACK_KEY: 'vereino-ephemeral-fallback-key',
    DB_POOL_MIN: '2',
    DB_POOL_MAX: '20',
    CI: 'true',
  }
  if (keyStoreEnv === null) return env
  // The boot check refuses a derived-key fallback next to Vault (DD-K03); the pepper keeps the fallback's value. Set
  // empty rather than removed: `yarn initialize` writes a `.env` from `.env.example`, and dotenv fills in a variable
  // that is missing but never one that is set, even to an empty string (which the platform and the check read as unset).
  return {
    ...env,
    TENANT_DATA_ENCRYPTION_FALLBACK_KEY: '',
    TENANT_DATA_ENCRYPTION_KEY: '',
    ALLOW_DERIVED_KMS_FALLBACK: '',
    ...keyStoreEnv,
  }
}

export async function startDatabase({ image = DEFAULT_POSTGRES_IMAGE, testcontainers, env = process.env, retry = {} }) {
  // Read by testcontainers when it starts Ryuk with the first container of this process.
  env.RYUK_CONTAINER_IMAGE ||= DEFAULT_RYUK_IMAGE
  const { GenericContainer, Wait } = testcontainers ?? (await import('testcontainers'))
  const definition = new GenericContainer(image)
    .withEnvironment({ POSTGRES_DB: 'vereino_test', POSTGRES_USER: 'vereino', POSTGRES_PASSWORD: 'secret' })
    .withCopyContentToContainer([
      { content: POSTGRES_INIT_SQL, target: '/docker-entrypoint-initdb.d/00-extensions.sql' },
    ])
    .withExposedPorts(5432)
    .withLabels(ciSlotLabels(env))
    .withWaitStrategy(Wait.forLogMessage(/database system is ready to accept connections/, 2))
  // A shared rootless Docker may hand out a host port the host already uses (#1351).
  const container = await startWithPortRetry(() => definition.start(), { ...retry, label: 'PostgreSQL' })
  const databaseUrl = `postgres://vereino:secret@${container.getHost()}:${String(container.getMappedPort(5432))}/vereino_test`
  return { databaseUrl, stop: () => container.stop() }
}

export function runYarn(args, { env, cwd = APP_ROOT, spawnSyncImpl = spawnSync }) {
  const result = spawnSyncImpl('yarn', args, { cwd, env, stdio: 'inherit', shell: process.platform === 'win32' })
  return result.status ?? 1
}

/**
 * `runYarn` without blocking the runner's event loop: the Playwright run takes most of a shard, and the OAuth fake
 * relay of this process must keep answering meanwhile (#1939). Resolves the exit status (1 when killed).
 */
export function runYarnAsync(args, { env, cwd = APP_ROOT, spawnImpl = spawn }) {
  return new Promise((resolve) => {
    const child = spawnImpl('yarn', args, { cwd, env, stdio: 'inherit', shell: process.platform === 'win32' })
    child.once('error', () => resolve(1))
    child.once('exit', (code) => resolve(code ?? 1))
  })
}

export function startApp({ env, cwd = APP_ROOT, spawnImpl = spawn, platform = process.platform }) {
  const child = spawnImpl('yarn', ['start'], {
    cwd,
    env,
    stdio: 'inherit',
    shell: platform === 'win32',
    detached: platform !== 'win32',
  })
  const state = { exited: false }
  child.on('exit', () => {
    state.exited = true
  })
  return { child, hasExited: () => state.exited }
}

// Stops the server and every process it spawned (Next.js, workers).
export function stopProcessTree(
  child,
  { platform = process.platform, spawnSyncImpl = spawnSync, kill = process.kill } = {},
) {
  if (platform === 'win32') {
    spawnSyncImpl('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    return
  }
  try {
    kill(-child.pid, 'SIGTERM')
  } catch {
    // the process group is already gone
  }
}

async function probe(baseUrl, fetchImpl) {
  try {
    const page = await fetchImpl(`${baseUrl}/login`)
    if (page.status !== 200) return false
    const body = new URLSearchParams(SEEDED_ADMIN).toString()
    const login = await fetchImpl(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
    })
    if (!login.ok) return false
    const json = await login.json()
    return typeof json.token === 'string' && json.token.length > 0
  } catch {
    return false
  }
}

// Ready = the sign-in page renders and the seeded admin gets a token.
export async function waitForReady({
  baseUrl,
  hasExited,
  fetchImpl = fetch,
  timeoutMs = 180_000,
  intervalMs = 2_000,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = Date.now,
}) {
  const deadline = now() + timeoutMs
  while (now() < deadline) {
    if (hasExited()) throw new Error('[internal] the app process exited before it became ready')
    if (await probe(baseUrl, fetchImpl)) return
    await sleep(intervalMs)
  }
  throw new Error(`[internal] the app was not ready within ${String(timeoutMs / 1000)}s at ${baseUrl}`)
}

export function waitForSignal(processRef = process) {
  return new Promise((resolve) => {
    processRef.once('SIGINT', resolve)
    processRef.once('SIGTERM', resolve)
  })
}

export async function runEphemeral({ argv, deps = {}, log = console.log }) {
  const options = parseArgs(argv)
  const {
    env: runnerEnv = process.env,
    startDatabaseImpl = startDatabase,
    runYarnImpl = runYarn,
    startAppImpl = startApp,
    waitForReadyImpl = waitForReady,
    stopImpl = stopProcessTree,
    waitForSignalImpl = waitForSignal,
    findFreePortImpl = findFreePort,
    runYarnAsyncImpl = runYarnAsync,
    startOAuthFakeRelayImpl = startOAuthFakeRelay,
    startKeyStoreImpl = startKeyStore,
    useVault = wantsVault(),
    image = process.env.VEREINO_IT_POSTGRES_IMAGE,
    stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-ephemeral-')),
  } = deps
  // Checked before anything starts, so a mistyped id costs no container or build (#2129).
  const fixedIds = fixedIdsFromEnv(runnerEnv)
  log(`[ephemeral] starting PostgreSQL (${image ?? DEFAULT_POSTGRES_IMAGE})`)
  const database = await startDatabaseImpl({ image })
  let app = null
  let keyStore = null
  let relay = null
  try {
    if (useVault) {
      log('[ephemeral] starting the key store (Vault)')
      keyStore = await startKeyStoreImpl()
    }
    // `start` keeps DEFAULT_PORT, which CI and the docs rely on (BACKWARD_COMPATIBILITY.md); `test` takes a free port.
    const port = options.port ?? (options.mode === 'start' ? DEFAULT_PORT : await findFreePortImpl())
    // Only `test` runs the specs that start the OAuth fake; `start` keeps social sign-in disabled. The relay holds the
    // fake's address for the whole run, so no other process can take it before a spec starts the fake (#1939).
    const oauthFakeTargetFile = path.join(stateDir, 'oauth-fake-target')
    if (options.mode === 'test') relay = await startOAuthFakeRelayImpl({ targetFile: oauthFakeTargetFile })
    const env = buildAppEnv({
      databaseUrl: database.databaseUrl,
      port,
      stateDir,
      oauthFakePort: relay ? relay.port : null,
      oauthFakeTargetFile: relay ? oauthFakeTargetFile : null,
      keyStoreEnv: keyStore ? keyStore.env : null,
      baseEnv: runnerEnv,
      operator: fixedIds.operator,
      isolationTenantId: fixedIds.isolationTenantId,
    })
    const steps = options.build ? [['initialize'], ['build']] : [['initialize']]
    if (options.mode === 'smoke') steps.push(SMOKE_CLI_COMMAND)
    for (const step of steps) {
      log(`[ephemeral] yarn ${step.join(' ')}`)
      if (runYarnImpl(step, { env }) !== 0) throw new Error(`[internal] yarn ${step.join(' ')} failed`)
    }
    log(`[ephemeral] starting the app on ${env.BASE_URL}`)
    app = startAppImpl({ env })
    await waitForReadyImpl({ baseUrl: env.BASE_URL, hasExited: app.hasExited })
    log(`[ephemeral] ready at ${env.BASE_URL} (sign in as ${SEEDED_ADMIN.email})`)
    if (options.mode === 'smoke') {
      log('[ephemeral] smoke passed: the CLI commands ran and the server answered')
      return 0
    }
    if (options.mode === 'start') {
      await waitForSignalImpl()
      return 0
    }
    // Same as the platform runner: make sure the Chromium build Playwright expects is present.
    if (runYarnImpl(['playwright', 'install', 'chromium'], { env }) !== 0) {
      throw new Error('[internal] yarn playwright install chromium failed')
    }
    const args = ['playwright', 'test', '--config', PLAYWRIGHT_CONFIG, ...(options.filter ? [options.filter] : [])]
    return await runYarnAsyncImpl(args, { env: options.shard ? { ...env, [SHARD_ENV]: options.shard } : env })
  } finally {
    if (app) stopImpl(app.child)
    if (relay) await relay.stop()
    if (keyStore) await keyStore.stop()
    await database.stop()
    fs.rmSync(stateDir, { recursive: true, force: true })
    log('[ephemeral] stopped')
  }
}

/* node:coverage ignore next 9 */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = await runEphemeral({ argv: process.argv.slice(2) })
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
