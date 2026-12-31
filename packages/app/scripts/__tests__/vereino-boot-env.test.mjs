// Unit tests for the boot-time environment check (engineering standards S8.10, ENG-TEST-12; issue #462).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  findBootEnvProblems,
  findBootEnvWarnings,
  formatBootEnvProblems,
  KEY_STORE_RULES,
  onDeployedHost,
  OPERATOR_SENDER_VARIABLES,
  operatorSenderProblem,
  RATE_LIMIT_RULES,
  REQUIRED_VARIABLES,
  runCli,
  senderAddress,
  STYLE_REFRESH_VALUES,
  styleRefreshProblem,
  VEREINO_ENVIRONMENTS,
} from '../vereino-boot-env.mjs'

const SECRET_VALUE = 'postgres://owner:very-secret-password@db.internal:5432/vereino'

const PRODUCTION = {
  NODE_ENV: 'production',
  DATABASE_URL: SECRET_VALUE,
  JWT_SECRET: 'a-long-signing-secret-value',
  APP_URL: 'https://vereino.example',
  CACHE_STRATEGY: 'redis',
  QUEUE_STRATEGY: 'async',
  REDIS_URL: 'redis://default:redis-secret@redis.internal:6379',
}

test('a complete production environment has no problems', () => {
  assert.deepEqual(findBootEnvProblems(PRODUCTION), [])
})

test('a development environment needs only the database URL', () => {
  assert.deepEqual(findBootEnvProblems({ DATABASE_URL: 'postgresql://localhost/vereino' }), [])
  assert.deepEqual(findBootEnvProblems({ NODE_ENV: 'development' }), [
    'DATABASE_URL is missing (a postgres:// connection URL)',
  ])
})

test('every missing production variable is named', () => {
  assert.deepEqual(findBootEnvProblems({ NODE_ENV: 'production', CACHE_STRATEGY: 'redis', QUEUE_STRATEGY: 'async' }), [
    'DATABASE_URL is missing (a postgres:// connection URL)',
    'JWT_SECRET is missing (the token signing secret)',
    'APP_URL is missing (the public http(s) base URL)',
    'CACHE_REDIS_URL or REDIS_URL is missing (a Redis URL, because CACHE_STRATEGY=redis)',
    'QUEUE_REDIS_URL or REDIS_URL is missing (a Redis URL, because QUEUE_STRATEGY=async)',
  ])
})

test('an empty or blank value counts as missing', () => {
  assert.deepEqual(findBootEnvProblems({ ...PRODUCTION, DATABASE_URL: '' }), [
    'DATABASE_URL is missing (a postgres:// connection URL)',
  ])
  assert.deepEqual(findBootEnvProblems({ ...PRODUCTION, JWT_SECRET: '   ' }), [
    'JWT_SECRET is missing (the token signing secret)',
  ])
})

test('a malformed value is invalid and its value is never echoed', () => {
  const problems = findBootEnvProblems({
    ...PRODUCTION,
    DATABASE_URL: 'mysql://root:hunter2@db/x',
    APP_URL: 'vereino.example',
  })
  assert.deepEqual(problems, [
    'DATABASE_URL is invalid (expected a postgres:// connection URL)',
    'APP_URL is invalid (expected the public http(s) base URL)',
  ])
  assert.ok(!problems.join('\n').includes('hunter2'))
})

test('a subsystem Redis URL replaces REDIS_URL', () => {
  const { REDIS_URL: _unused, ...withoutRedis } = PRODUCTION
  assert.deepEqual(
    findBootEnvProblems({
      ...withoutRedis,
      CACHE_REDIS_URL: 'redis://cache:6379',
      QUEUE_REDIS_URL: 'redis://queue:6379',
    }),
    [],
  )
})

test('Redis is not required by the sqlite cache and the local queue', () => {
  assert.deepEqual(
    findBootEnvProblems({ ...PRODUCTION, REDIS_URL: undefined, CACHE_STRATEGY: 'sqlite', QUEUE_STRATEGY: 'local' }),
    [],
  )
})

test('every required row names at least one variable and a reason', () => {
  for (const row of REQUIRED_VARIABLES) {
    assert.ok(row.names.length > 0)
    assert.ok(row.reason.length > 0)
  }
})

test('formatBootEnvProblems lists the problems or returns null', () => {
  assert.equal(formatBootEnvProblems([]), null)
  const message = formatBootEnvProblems(['DATABASE_URL is missing (a postgres:// connection URL)'])
  assert.match(message ?? '', /Refusing to start/)
  assert.match(message ?? '', /\n {2}- DATABASE_URL is missing/)
})

test('runCli exits 0 on a complete environment and writes nothing', () => {
  const written = []
  assert.equal(runCli({ env: PRODUCTION, error: (message) => written.push(message) }), 0)
  assert.deepEqual(written, [])
})

test('runCli exits 1 naming the missing variable without printing any value', () => {
  const written = []
  assert.equal(runCli({ env: { ...PRODUCTION, JWT_SECRET: '' }, error: (message) => written.push(message) }), 1)
  assert.equal(written.length, 1)
  assert.match(written[0], /JWT_SECRET is missing/)
  for (const value of Object.values(PRODUCTION)) {
    if (value !== 'production' && value !== 'redis' && value !== 'async') assert.ok(!written[0].includes(value))
  }
})

test('runCli defaults to process.env and stderr', (t) => {
  const writes = []
  t.mock.method(process.stderr, 'write', (chunk) => {
    writes.push(String(chunk))
    return true
  })
  const saved = process.env.DATABASE_URL
  t.after(() => {
    if (saved === undefined) delete process.env.DATABASE_URL
    else process.env.DATABASE_URL = saved
  })
  process.env.DATABASE_URL = 'not-a-url'
  const code = runCli()
  assert.equal(code, 1)
  assert.match(writes.join(''), /DATABASE_URL is invalid/)
})

// Rate limits (#738): the platform limiter's settings a deployment must not run with.
const RAILWAY = {
  ...PRODUCTION,
  RAILWAY_ENVIRONMENT_NAME: 'staging',
  RATE_LIMIT_STRATEGY: 'redis',
  RATE_LIMIT_TRUST_PROXY_DEPTH: '1',
}

test('a complete Railway environment has no rate-limit problems or warnings', () => {
  assert.deepEqual(findBootEnvProblems(RAILWAY), [])
  assert.deepEqual(findBootEnvWarnings(RAILWAY), [])
})

test('the redis strategy needs REDIS_URL itself, which is all the limiter reads', () => {
  const { REDIS_URL: _unused, ...withoutRedis } = RAILWAY
  assert.deepEqual(
    findBootEnvProblems({ ...withoutRedis, CACHE_REDIS_URL: 'redis://cache:6379', QUEUE_REDIS_URL: 'redis://q:6379' }),
    ['REDIS_URL is missing (the rate limiter reads it, because RATE_LIMIT_STRATEGY=redis)'],
  )
})

test('an unknown strategy and a malformed proxy depth are invalid anywhere', () => {
  assert.deepEqual(
    findBootEnvProblems({ ...PRODUCTION, RATE_LIMIT_STRATEGY: 'disk', RATE_LIMIT_TRUST_PROXY_DEPTH: 'one' }),
    [
      'RATE_LIMIT_STRATEGY is invalid (expected memory or redis)',
      'RATE_LIMIT_TRUST_PROXY_DEPTH is invalid (expected a whole number of trusted proxies)',
    ],
  )
  assert.deepEqual(findBootEnvProblems({ ...PRODUCTION, RATE_LIMIT_TRUST_PROXY_DEPTH: ' 2 ' }), [])
})

// DD-H08 of the VPS spec (#944): a host of its own sets VEREINO_ENVIRONMENT instead of RAILWAY_ENVIRONMENT_NAME.
const { RAILWAY_ENVIRONMENT_NAME: _railway, ...VPS_BASE } = RAILWAY
const VPS = { ...VPS_BASE, VEREINO_ENVIRONMENT: 'production' }
const DEPLOYED_HOSTS = [
  ['Railway', RAILWAY],
  ['a VPS (VEREINO_ENVIRONMENT)', VPS],
]

test('a complete VPS environment has no rate-limit problems or warnings', () => {
  assert.deepEqual(findBootEnvProblems(VPS), [])
  assert.deepEqual(findBootEnvWarnings(VPS), [])
  assert.deepEqual(findBootEnvProblems({ ...VPS, VEREINO_ENVIRONMENT: ' staging ' }), [])
})

test('only a staging host may list the clubs of the nightly pilot refresh (#1608)', () => {
  const slugs = { VEREINO_PILOT_REFRESH_SLUGS: 'club-a,club-b' }
  const refused = ['VEREINO_PILOT_REFRESH_SLUGS must not be set outside staging (it refreshes pilot clubs every night)']
  assert.deepEqual(findBootEnvProblems({ ...VPS, ...slugs }), refused)
  assert.deepEqual(findBootEnvProblems({ ...RAILWAY, ...slugs, RAILWAY_ENVIRONMENT_NAME: 'production' }), refused)
  assert.deepEqual(findBootEnvProblems({ ...VPS, VEREINO_PILOT_REFRESH_SLUGS: ' ' }), [])
  assert.deepEqual(findBootEnvProblems({ ...VPS, ...slugs, VEREINO_ENVIRONMENT: ' staging ' }), [])
  assert.deepEqual(findBootEnvProblems({ ...RAILWAY, ...slugs, RAILWAY_ENVIRONMENT_NAME: 'Staging' }), [])
  assert.deepEqual(
    findBootEnvProblems({
      ...RAILWAY,
      ...slugs,
      RAILWAY_ENVIRONMENT_NAME: 'staging',
      VEREINO_ENVIRONMENT: 'production',
    }),
    refused,
  )
})

for (const [name, host] of DEPLOYED_HOSTS) {
  test(`${name} refuses the memory strategy, disabled limits and the integration-test switch`, () => {
    assert.deepEqual(
      findBootEnvProblems({
        ...host,
        RATE_LIMIT_STRATEGY: undefined,
        RATE_LIMIT_ENABLED: 'false',
        OM_INTEGRATION_TEST: 'true',
        OM_TEST_MODE: '1',
      }),
      [
        'RATE_LIMIT_STRATEGY must be redis on a deployed host (shared counters that survive a deploy)',
        'RATE_LIMIT_ENABLED must not be false on a deployed host',
        'OM_INTEGRATION_TEST must not be set on a deployed host (it switches rate limits off)',
        'OM_TEST_MODE must not be set on a deployed host (it captures e-mail and lets a request pick the test limiter)',
      ],
    )
    assert.deepEqual(findBootEnvProblems({ ...host, RATE_LIMIT_ENABLED: 'true', OM_INTEGRATION_TEST: 'false' }), [])
  })

  test(`${name} refuses the pilot register's non-production switch (#993)`, () => {
    assert.deepEqual(findBootEnvProblems({ ...host, VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION: '1' }), [
      'VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION must not be set on a deployed host (it lets staging act on pilots)',
    ])
    assert.deepEqual(findBootEnvProblems({ ...host, VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION: ' ' }), [])
    assert.deepEqual(findBootEnvProblems({ ...host, VEREINO_WEB_PUSH_ALLOW_TEST_ENDPOINTS: '1' }), [
      'VEREINO_WEB_PUSH_ALLOW_TEST_ENDPOINTS must not be set on a deployed host (it admits test push endpoints)',
    ])
    assert.deepEqual(findBootEnvProblems({ ...host, VEREINO_WEB_PUSH_ALLOW_TEST_ENDPOINTS: ' ' }), [])
  })

  test(`an unset or zero proxy depth on ${name} is a warning, not a stop`, () => {
    for (const depth of [undefined, '', '0']) {
      const env = { ...host, RATE_LIMIT_TRUST_PROXY_DEPTH: depth }
      assert.deepEqual(findBootEnvProblems(env), [])
      assert.equal(findBootEnvWarnings(env).length, 1)
      assert.match(findBootEnvWarnings(env)[0], /RATE_LIMIT_TRUST_PROXY_DEPTH is unset or 0/)
    }
  })
}

test('VEREINO_ENVIRONMENT accepts only staging or production', () => {
  assert.deepEqual(VEREINO_ENVIRONMENTS, ['staging', 'production'])
  assert.deepEqual(findBootEnvProblems({ ...VPS, VEREINO_ENVIRONMENT: 'prod' }), [
    'VEREINO_ENVIRONMENT is invalid (expected staging or production)',
  ])
})

test('onDeployedHost: Railway or VEREINO_ENVIRONMENT, blank values count as unset', () => {
  assert.equal(onDeployedHost({}), false)
  assert.equal(onDeployedHost({ RAILWAY_ENVIRONMENT_NAME: ' ', VEREINO_ENVIRONMENT: '' }), false)
  assert.equal(onDeployedHost({ RAILWAY_ENVIRONMENT_NAME: 'staging' }), true)
  assert.equal(onDeployedHost({ VEREINO_ENVIRONMENT: 'staging' }), true)
})

test('with neither variable set the rate-limit settings stay free (local runs, the integration runner)', () => {
  assert.deepEqual(
    findBootEnvProblems({ ...PRODUCTION, RATE_LIMIT_ENABLED: 'false', OM_INTEGRATION_TEST: 'true', OM_TEST_MODE: '1' }),
    [],
  )
  assert.deepEqual(findBootEnvWarnings(PRODUCTION), [])
})

test('every rate-limit rule names its problem', () => {
  for (const rule of RATE_LIMIT_RULES) assert.ok(rule.problem.length > 0)
})

test('every start script that runs the boot check sets the rate-limit store default first', async () => {
  const { readFile } = await import('node:fs/promises')
  const root = new URL('../../../../scripts/', import.meta.url)
  for (const kind of ['start', 'worker', 'predeploy']) {
    // The Railway names are aliases of the `vereino-*.sh` scripts until the Railway project is deleted (#945).
    const alias = await readFile(new URL(`railway-${kind}.sh`, root), 'utf8')
    assert.match(alias, new RegExp(`^exec sh "\\$\\(dirname "\\$0"\\)/vereino-${kind}\\.sh" "\\$@"$`, 'm'))
    const name = `vereino-${kind}.sh`
    const script = await readFile(new URL(name, root), 'utf8')
    const defaultAt = script.indexOf('export RATE_LIMIT_STRATEGY="${RATE_LIMIT_STRATEGY:-redis}"')
    const checkAt = script.indexOf('node ./packages/app/scripts/vereino-boot-env.mjs')
    assert.ok(checkAt > 0, `${name} runs the boot check`)
    assert.ok(defaultAt > 0 && defaultAt < checkAt, `${name} sets the default before the boot check`)
  }
})

// Key store (#740, DD-K03 of `.ai/specs/2026-11-26-vereino-key-store-and-key-inventory.md`).
const VAULT_MODE = {
  ...PRODUCTION,
  VEREINO_KEY_STORE: 'vault',
  VAULT_ADDR: 'http://vault.railway.internal:8200',
  VAULT_TOKEN: 'hvs.app-token-secret-value',
  VAULT_KV_PATH: 'secret/data',
  VAULT_REQUEST_TIMEOUT_MS: '3000',
  LOOKUP_HASH_PEPPER: 'pepper-secret-value',
}

test("the derived mode is the default and today's fallback-key configuration passes", () => {
  const derived = { ...PRODUCTION, TENANT_DATA_ENCRYPTION_FALLBACK_KEY: 'fallback-secret-value' }
  assert.deepEqual(findBootEnvProblems(derived), [])
  assert.deepEqual(findBootEnvProblems({ ...derived, VEREINO_KEY_STORE: 'derived' }), [])
  assert.deepEqual(findBootEnvProblems({ ...derived, VEREINO_KEY_STORE: '  ' }), [])
  assert.deepEqual(findBootEnvWarnings(derived), [])
})

test('an unknown key-store mode is invalid', () => {
  assert.deepEqual(findBootEnvProblems({ ...PRODUCTION, VEREINO_KEY_STORE: 'kms' }), [
    'VEREINO_KEY_STORE is invalid (expected derived or vault)',
  ])
})

test('a complete vault-mode environment has no problems or warnings', () => {
  assert.deepEqual(findBootEnvProblems(VAULT_MODE), [])
  assert.deepEqual(findBootEnvProblems({ ...VAULT_MODE, VAULT_KV_PATH: undefined }), [])
  assert.deepEqual(findBootEnvProblems({ ...VAULT_MODE, VAULT_KV_PATH: 'secret/data/' }), [])
  assert.deepEqual(findBootEnvProblems({ ...VAULT_MODE, TENANT_DATA_ENCRYPTION: 'yes' }), [])
  assert.deepEqual(findBootEnvWarnings(VAULT_MODE), [])
})

test('vault mode needs the Vault address, the app token and a pinned pepper', () => {
  assert.deepEqual(
    findBootEnvProblems({ ...VAULT_MODE, VAULT_ADDR: '', VAULT_TOKEN: undefined, LOOKUP_HASH_PEPPER: ' ' }),
    [
      'VAULT_ADDR is missing (the private http(s) URL of Vault, because VEREINO_KEY_STORE=vault)',
      'VAULT_TOKEN is missing (the vereino-app token, because VEREINO_KEY_STORE=vault)',
      'LOOKUP_HASH_PEPPER is missing (pin it to the old fallback key before VEREINO_KEY_STORE=vault, DD-K04)',
    ],
  )
})

test('vault mode refuses a malformed address and any KV path but the granted one', () => {
  assert.deepEqual(findBootEnvProblems({ ...VAULT_MODE, VAULT_ADDR: 'vault:8200', VAULT_KV_PATH: 'kv/data' }), [
    'VAULT_ADDR is invalid (expected the private http(s) URL of Vault)',
    'VAULT_KV_PATH must be secret/data (the only path the vereino-app policy grants)',
  ])
})

test('vault mode refuses every derived-key fallback and disabled encryption (BR-K4)', () => {
  const problems = findBootEnvProblems({
    ...VAULT_MODE,
    TENANT_DATA_ENCRYPTION_FALLBACK_KEY: 'fallback-secret-value',
    TENANT_DATA_ENCRYPTION_KEY: 'legacy-secret-value',
    ALLOW_DERIVED_KMS_FALLBACK: 'true',
    TENANT_DATA_ENCRYPTION: 'no',
  })
  assert.deepEqual(problems, [
    'TENANT_DATA_ENCRYPTION_FALLBACK_KEY must not be set when VEREINO_KEY_STORE=vault (derived-key fallback)',
    'TENANT_DATA_ENCRYPTION_KEY must not be set when VEREINO_KEY_STORE=vault (derived-key fallback)',
    'ALLOW_DERIVED_KMS_FALLBACK must not be set when VEREINO_KEY_STORE=vault (derived-key fallback)',
    'TENANT_DATA_ENCRYPTION must not be off when VEREINO_KEY_STORE=vault',
  ])
  for (const value of [
    'fallback-secret-value',
    'legacy-secret-value',
    'hvs.app-token-secret-value',
    'pepper-secret-value',
  ]) {
    assert.ok(!problems.join('\n').includes(value))
  }
})

test('the derived mode refuses Vault variables (the mixed state of DD-K02)', () => {
  const expected = [
    'VAULT_ADDR and VAULT_TOKEN must not be set while VEREINO_KEY_STORE is derived (set VEREINO_KEY_STORE=vault and remove the fallback key in the same deploy, docs/ops/key-store.md)',
  ]
  assert.deepEqual(findBootEnvProblems({ ...PRODUCTION, VAULT_ADDR: 'http://vault:8200' }), expected)
  assert.deepEqual(findBootEnvProblems({ ...PRODUCTION, VEREINO_KEY_STORE: 'derived', VAULT_TOKEN: 't' }), expected)
})

test('vault mode warns about a Vault timeout below 3000 ms', () => {
  for (const timeout of [undefined, '', '1000', 'slow']) {
    const warnings = findBootEnvWarnings({ ...VAULT_MODE, VAULT_REQUEST_TIMEOUT_MS: timeout })
    assert.equal(warnings.length, 1)
    assert.match(warnings[0], /VAULT_REQUEST_TIMEOUT_MS is unset or below 3000/)
  }
  assert.deepEqual(findBootEnvWarnings({ ...VAULT_MODE, VAULT_REQUEST_TIMEOUT_MS: '5000' }), [])
})

test('every key-store rule names its problem', () => {
  for (const rule of KEY_STORE_RULES) assert.ok(rule.problem.length > 0)
})

test('the operator sender is an address or "Name <address>" while the instance Resend key sends (#1930, #1932)', () => {
  const resend = { RESEND_API_KEY: 're_secret_key' }
  assert.equal(operatorSenderProblem({}), null)
  assert.equal(operatorSenderProblem({ NOTIFICATIONS_EMAIL_FROM: 'bad' }), null)
  assert.equal(operatorSenderProblem({ ...resend, NOTIFICATIONS_EMAIL_FROM: ' noreply@mail.example.org ' }), null)
  assert.equal(
    operatorSenderProblem({ ...resend, NOTIFICATIONS_EMAIL_FROM: 'Vereino <noreply@mail.example.org>' }),
    null,
  )
  assert.equal(operatorSenderProblem({ ...resend, ADMIN_EMAIL: 'ops@example.org' }), null)
  const invalid = operatorSenderProblem({ ...resend, NOTIFICATIONS_EMAIL_FROM: 'Vereino <noreply-at-example.org>' })
  assert.match(String(invalid), /^NOTIFICATIONS_EMAIL_FROM is not an e-mail address or "Name <address>"/)
  assert.doesNotMatch(String(invalid), /noreply|re_secret_key/)
  const fallback = operatorSenderProblem({ ...resend, NOTIFICATIONS_EMAIL_FROM: ' ', EMAIL_FROM: 'Vereino' })
  assert.match(String(fallback), /^EMAIL_FROM is not an e-mail address/)
  assert.match(
    String(operatorSenderProblem(resend)),
    new RegExp(`^${OPERATOR_SENDER_VARIABLES.join(' or ')} is missing`),
  )
  assert.deepEqual(findBootEnvWarnings({ ...resend, EMAIL_FROM: 'bad' }).length, 1)
})

test('senderAddress reads the address of a bare or named sender', () => {
  assert.equal(senderAddress(' noreply@mail.example.org '), 'noreply@mail.example.org')
  assert.equal(senderAddress('"Club A via Vereino" < noreply@mail.example.org >'), 'noreply@mail.example.org')
  assert.equal(senderAddress('Vereino <>'), null)
  assert.equal(senderAddress('noreply'), null)
})

test('VEREINO_STYLE_REFRESH: unset or a known value is quiet, anything else warns without the value (#2162)', () => {
  assert.deepEqual(STYLE_REFRESH_VALUES, ['off', 'member', 'all'])
  for (const value of [undefined, '', ' off', 'MEMBER', 'all']) {
    assert.equal(styleRefreshProblem({ VEREINO_STYLE_REFRESH: value }), null, String(value))
  }
  const warning = styleRefreshProblem({ VEREINO_STYLE_REFRESH: 'secret-on' })
  assert.match(warning, /^VEREINO_STYLE_REFRESH is not off, member, all: the app runs with the switch off/)
  assert.doesNotMatch(warning, /secret-on/)
  assert.ok(findBootEnvWarnings({ VEREINO_STYLE_REFRESH: 'on' }).includes(warning))
})
