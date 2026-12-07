// Unit tests of the key-store (Vault) snapshot in the nightly backup job and its restore (key store spec DD-K10,
// BR-K3, J-K03; issue #740). The binaries are replaced by a scripted `run`, the streaming `age` by a fake `spawn`
// and Vault by a recording `fetch`; `backup.test.mjs` covers the database dump itself.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { PassThrough } from 'node:stream'
import { test } from 'node:test'
import { expiredBackups, snapshotForDump, streamInto, vaultUrl } from '../../../../scripts/backup-common.mjs'
import { main as dumpMain, SNAPSHOT_PATH, VAULT_VARIABLES } from '../../../../scripts/backup-dump.mjs'
import {
  main as restoreMain,
  parseArgs,
  SNAPSHOT_FORCE_PATH,
  VAULT_TOKEN_VARIABLE,
} from '../../../../scripts/backup-restore.mjs'

const KEY = 'age1qyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqs3290gq'
const TOKEN = 'hvs.snapshot-token-value'
const BUCKET_ENV = {
  BACKUP_S3_BUCKET: 'vereino-backups',
  BACKUP_S3_ENDPOINT: 'https://s3.example.eu',
  BACKUP_S3_ACCESS_KEY_ID: 'access',
  BACKUP_S3_SECRET_ACCESS_KEY: 'secret-value',
}
const VAULT_ENV = { BACKUP_VAULT_ADDR: 'http://vault.railway.internal:8200/', BACKUP_VAULT_TOKEN: TOKEN }

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backup-vault-test-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

// A scripted `run` as in backup.test.mjs: `respond(steps)` returns `{ code, stdout, stderr }`; an `age --output`
// step that succeeds writes `ciphertext` to its output file.
function scriptedRun(respond = () => ({})) {
  const calls = []
  const run = async (steps, options = {}) => {
    calls.push({ steps, options })
    const outcome = respond(steps) ?? {}
    const outcomes = Array.isArray(outcome) ? outcome : steps.map(() => outcome)
    const results = steps.map((step, index) => ({
      command: step.command,
      code: outcomes[index]?.code ?? 0,
      stderr: outcomes[index]?.stderr ?? '',
    }))
    for (const [index, step] of steps.entries()) {
      const output = step.args.indexOf('--output')
      if (step.command === 'age' && output >= 0 && results.every((result) => result.code === 0))
        fs.writeFileSync(step.args[output + 1], index === 0 ? 'plaintext' : 'ciphertext')
    }
    return { results, stdout: outcomes.at(-1)?.stdout ?? '', ok: results.every((result) => result.code === 0) }
  }
  return { run, calls }
}

function collector() {
  const lines = []
  return { write: (text) => lines.push(JSON.parse(text)), lines }
}

const listing = (names) => JSON.stringify(names.map((Name) => ({ Name, IsDir: false })))

// A fake child process for `streamInto`: it reads stdin to the end, then writes `--output` and closes with `code`.
// `missing` emits a spawn error (then `close`, as Node does); `hang` never ends on its own (only `kill()` closes it,
// with no exit code); `epipe` makes stdin fail as when the process exits before reading everything.
function fakeAge({ code = 0, stderr = '', missing = false, hang = false, epipe = false } = {}) {
  const spawned = []
  const spawnImpl = (command, args, options) => {
    const child = new EventEmitter()
    child.stdin = new PassThrough()
    child.stderr = new PassThrough()
    const record = { command, args, options, input: '', killed: false }
    spawned.push(record)
    child.kill = () => {
      record.killed = true
      setImmediate(() => child.emit('close', null))
    }
    if (missing) {
      setImmediate(() => {
        child.emit('error', new Error('spawn age ENOENT'))
        child.emit('close', -2)
      })
      return child
    }
    child.stdin.on('data', (chunk) => {
      record.input += String(chunk)
    })
    if (epipe) setImmediate(() => child.stdin.emit('error', new Error('write EPIPE')))
    child.stdin.on('end', () => {
      if (hang) return
      const output = args.indexOf('--output')
      if (code === 0 && output >= 0) fs.writeFileSync(args[output + 1], `age(${record.input})`)
      child.stderr.end(stderr)
      setImmediate(() => child.emit('close', code))
    })
    return child
  }
  return { spawnImpl, spawned }
}

// A recording `fetch`: `answer(url, init)` returns a Response or throws.
function recordingFetch(answer) {
  const requests = []
  const fetchImpl = async (url, init = {}) => {
    requests.push({ url, init })
    return answer(url, init)
  }
  return { fetchImpl, requests }
}

const snapshotBody = (text = 'raft-snapshot-bytes') => new Response(text, { status: 200 })

function brokenBody() {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('partial'))
      controller.error(new Error('socket hang up'))
    },
  })
}

const clock = () => {
  let tick = 0
  return () => new Date(Date.UTC(2026, 10, 20, 2, 30, 0, (tick += 1000)))
}

function dumpEnv(dir, extra = {}) {
  const recipients = path.join(dir, 'recipients.txt')
  fs.writeFileSync(recipients, `# comment\n${KEY}\n`)
  return { ...BUCKET_ENV, DATABASE_URL: 'postgres://u:p@h/db', BACKUP_AGE_RECIPIENTS_FILE: recipients, ...extra }
}

const vaultSnapshots = (count) =>
  Array.from({ length: count }, (_, index) => `vereino-vault-2026-10-${String(index + 1).padStart(2, '0')}.snap.age`)

// --- shared helpers -------------------------------------------------------------------------------------------

test('vaultUrl joins the address and the API path with or without a trailing slash', () => {
  assert.equal(vaultUrl(' http://v:8200/ ', SNAPSHOT_PATH), 'http://v:8200/v1/sys/storage/raft/snapshot')
  assert.equal(vaultUrl('http://v:8200', SNAPSHOT_FORCE_PATH), 'http://v:8200/v1/sys/storage/raft/snapshot-force')
})

test('expiredBackups keeps the newest 30 Vault snapshots and ignores dumps and foreign files', () => {
  const names = [...vaultSnapshots(32).reverse(), 'vereino-2026-10-01.dump.age', 'vereino-vault-2026-10.snap.age']
  assert.deepEqual(expiredBackups(names, { kind: 'vault', keep: 30 }), [
    'vereino-vault-2026-10-01.snap.age',
    'vereino-vault-2026-10-02.snap.age',
  ])
})

test('snapshotForDump picks the first snapshot on or after the dump day, else the newest', () => {
  const names = [
    'vereino-vault-2026-11-20.snap.age',
    'vereino-vault-2026-11-18.snap.age',
    'vereino-vault-2026-11-19.snap.age',
    'notes.txt',
  ]
  assert.equal(snapshotForDump(names, 'prod/daily/vereino-2026-11-19.dump.age'), 'vereino-vault-2026-11-19.snap.age')
  // The same night's snapshot is missing (a failed run): the next one still holds every key of that dump.
  assert.equal(
    snapshotForDump(
      names.filter((name) => !name.includes('11-19')),
      'daily/vereino-2026-11-19.dump.age',
    ),
    'vereino-vault-2026-11-20.snap.age',
  )
  // A monthly copy is the first dump of its month.
  assert.equal(snapshotForDump(names, 'monthly/vereino-2026-11.dump.age'), 'vereino-vault-2026-11-18.snap.age')
  // A monthly copy older than every kept snapshot, a dump newer than all of them, or an undated name: the newest.
  assert.equal(snapshotForDump(names, 'monthly/vereino-2026-03.dump.age'), 'vereino-vault-2026-11-18.snap.age')
  assert.equal(snapshotForDump(names, 'vereino-2026-11-21.dump.age'), 'vereino-vault-2026-11-20.snap.age')
  assert.equal(snapshotForDump(names, 'manual/copy.dump.age'), 'vereino-vault-2026-11-20.snap.age')
  assert.equal(snapshotForDump(['x'], 'vereino-2026-11-19.dump.age'), null)
})

test('streamInto pipes the body into the process stdin and reports its exit code and stderr', async () => {
  const age = fakeAge({ code: 2, stderr: 'age: error: bad recipient', epipe: true })
  const result = await streamInto(snapshotBody('abc').body, { command: 'age', args: ['-e'], env: { PATH: '/p' } }, age)
  assert.deepEqual(result, { code: 2, stderr: 'age: error: bad recipient', interrupted: false })
  assert.equal(age.spawned[0].input, 'abc')
  assert.deepEqual(age.spawned[0].options, { env: { PATH: '/p' }, stdio: ['pipe', 'ignore', 'pipe'] })
})

test('streamInto counts a missing binary as 127 and a broken body as interrupted', async () => {
  const missing = await streamInto(snapshotBody().body, { command: 'age', args: [] }, fakeAge({ missing: true }))
  assert.equal(missing.code, 127)
  assert.match(missing.stderr, /age: command not found/)
  const age = fakeAge({ hang: true })
  const broken = await streamInto(brokenBody(), { command: 'age', args: [] }, age)
  assert.deepEqual(broken, { code: 1, stderr: '', interrupted: true })
  assert.equal(age.spawned[0].killed, true)
})

// --- nightly job ----------------------------------------------------------------------------------------------

test('dump: with both Vault variables the snapshot streams into age, is uploaded and vault/ keeps 30', async (t) => {
  const dir = tempDir(t)
  const { run, calls } = scriptedRun((steps) => {
    const [sub, target] = [steps[0].args[0], steps[0].args.at(-1)]
    if (sub !== 'lsjson') return {}
    if (target.endsWith('/vault'))
      return { stdout: listing([...vaultSnapshots(30), 'vereino-vault-2026-11-20.snap.age']) }
    return { code: 3, stderr: 'directory not found' }
  })
  const vault = recordingFetch(() => snapshotBody())
  const age = fakeAge()
  const out = collector()
  const code = await dumpMain({
    env: dumpEnv(dir, { ...VAULT_ENV, BACKUP_S3_PREFIX: 'prod' }),
    run,
    stdout: out.write,
    stderr: out.write,
    now: clock(),
    tmpDir: dir,
    fetchImpl: vault.fetchImpl,
    spawnImpl: age.spawnImpl,
  })
  assert.equal(code, 0)
  assert.equal(vault.requests.length, 1)
  assert.equal(vault.requests[0].url, 'http://vault.railway.internal:8200/v1/sys/storage/raft/snapshot')
  assert.deepEqual(vault.requests[0].init.headers, { 'X-Vault-Token': TOKEN })
  assert.ok(vault.requests[0].init.signal instanceof AbortSignal)
  assert.equal(age.spawned[0].input, 'raft-snapshot-bytes')
  assert.deepEqual(age.spawned[0].args.slice(0, 3), [
    '--encrypt',
    '--recipients-file',
    path.join(dir, 'recipients.txt'),
  ])
  assert.deepEqual(age.spawned[0].options.env, { PATH: '/usr/local/bin:/usr/bin:/bin' })
  const rclone = calls.map((call) => `${call.steps[0].args[0]} ${call.steps[0].args.at(-1)}`)
  assert.deepEqual(rclone.slice(-3), [
    'copyto :s3:vereino-backups/prod/vault/vereino-vault-2026-11-20.snap.age',
    'lsjson :s3:vereino-backups/prod/vault',
    'deletefile :s3:vereino-backups/prod/vault/vereino-vault-2026-10-01.snap.age',
  ])
  // The snapshot is uploaded after the dump and its pruning.
  assert.ok(rclone.indexOf('copyto :s3:vereino-backups/prod/daily/vereino-2026-11-20.dump.age') < rclone.length - 3)
  assert.deepEqual(
    out.lines.map((line) => line.msg),
    [
      'backup.dump.started',
      'Backup started',
      'backup.dump.succeeded',
      'backup.vault.succeeded',
      'backup.files.skipped',
      'Backup succeeded',
    ],
  )
  assert.deepEqual(out.lines[3], {
    level: 'info',
    job: 'backup:dump',
    msg: 'backup.vault.succeeded',
    key: 'prod/vault/vereino-vault-2026-11-20.snap.age',
    bytes: 'age(raft-snapshot-bytes)'.length,
    pruned: 1,
  })
  // The token reaches Vault in a header only: never a command line, an environment of a tool or a log line.
  assert.doesNotMatch(JSON.stringify({ calls, spawned: age.spawned, lines: out.lines }), /snapshot-token-value/)
  assert.deepEqual(fs.readdirSync(dir), ['recipients.txt'])
})

test('dump: only one Vault variable set is a missing-variable failure before anything runs', async (t) => {
  const dir = tempDir(t)
  for (const [present, absent] of [VAULT_VARIABLES, [...VAULT_VARIABLES].reverse()]) {
    const { run, calls } = scriptedRun()
    const err = collector()
    const env = dumpEnv(dir, { [present]: VAULT_ENV[present], [absent]: ' ' })
    assert.equal(await dumpMain({ env, run, stdout: () => {}, stderr: err.write, now: clock(), tmpDir: dir }), 1)
    assert.deepEqual(
      { reason: err.lines[0].reason, variables: err.lines[0].variables },
      { reason: 'missing-variable', variables: [absent] },
    )
    assert.equal(err.lines[1].step, 'missing-variable')
    assert.equal(calls.length, 0)
    assert.doesNotMatch(JSON.stringify(err.lines), /snapshot-token-value|railway\.internal/)
  }
})

test('dump: a failed database dump takes no Vault snapshot', async (t) => {
  const dir = tempDir(t)
  const { run } = scriptedRun((steps) => (steps[0].command === 'pg_dump' ? [{ code: 1 }, { code: 0 }] : {}))
  const vault = recordingFetch(() => snapshotBody())
  const err = collector()
  const env = dumpEnv(dir, VAULT_ENV)
  const code = await dumpMain({
    env,
    run,
    stdout: () => {},
    stderr: err.write,
    tmpDir: dir,
    fetchImpl: vault.fetchImpl,
  })
  assert.equal(code, 1)
  assert.equal(err.lines[0].reason, 'dump-failed')
  assert.equal(vault.requests.length, 0)
})

const vaultFailures = [
  [
    'vault-unreachable',
    { error: 'TimeoutError' },
    { fetch: () => Promise.reject(new DOMException('aborted', 'TimeoutError')) },
  ],
  [
    'vault-refused',
    { status: 403 },
    { fetch: () => new Response('{"errors":["permission denied"]}', { status: 403 }) },
  ],
  ['vault-refused', { status: 204 }, { fetch: () => new Response(null, { status: 204 }) }],
  ['vault-interrupted', {}, { fetch: () => new Response(brokenBody()), age: { hang: true } }],
  [
    'vault-encrypt-failed',
    { failed: [{ step: 'age', exitCode: 1, detail: 'age: error: no recipients' }] },
    { age: { code: 1, stderr: 'age: error: no recipients' } },
  ],
  ['upload-failed', {}, { respond: (steps) => (steps[0].args.at(-1).includes('/vault/') ? { code: 1 } : {}) }],
  [
    'unexpected',
    {},
    {
      spawnImpl: () => {
        throw new Error(`spawn failed ${TOKEN}`)
      },
    },
  ],
]

for (const [reason, fields, setup] of vaultFailures) {
  test(`dump: ${reason} keeps the uploaded dump, logs backup.vault.failed and fails the run`, async (t) => {
    const dir = tempDir(t)
    const { run, calls } = scriptedRun(
      setup.respond ?? ((steps) => (steps[0].args[0] === 'lsjson' ? { code: 3, stderr: 'directory not found' } : {})),
    )
    const pings = []
    const fetchImpl = async (url, init) => {
      if (url.startsWith('https://hc-ping.example')) {
        pings.push(url)
        return new Response('OK')
      }
      return (setup.fetch ?? (() => snapshotBody()))(url, init)
    }
    const out = collector()
    const err = collector()
    const code = await dumpMain({
      env: dumpEnv(dir, { ...VAULT_ENV, VEREINO_OPS_BACKUP_HEARTBEAT_URL: 'https://hc-ping.example/abc' }),
      run,
      stdout: out.write,
      stderr: err.write,
      now: clock(),
      tmpDir: dir,
      fetchImpl,
      spawnImpl: setup.spawnImpl ?? fakeAge(setup.age).spawnImpl,
    })
    assert.equal(code, 1)
    assert.ok(
      calls.some((call) => call.steps[0].args.at(-1) === ':s3:vereino-backups/daily/vereino-2026-11-20.dump.age'),
    )
    assert.ok(!calls.some((call) => call.steps[0].args[0] === 'deletefile'))
    assert.equal(out.lines.at(-2).msg, 'backup.dump.succeeded')
    assert.equal(out.lines.at(-1).msg, 'backup.files.skipped')
    const { level, job, msg, key, reason: logged, ...rest } = err.lines[0]
    assert.deepEqual(
      { level, job, msg, key, reason: logged },
      {
        level: 'error',
        job: 'backup:dump',
        msg: 'backup.vault.failed',
        key: 'vault/vereino-vault-2026-11-20.snap.age',
        reason,
      },
    )
    if (reason !== 'upload-failed') assert.deepEqual(rest, fields)
    assert.equal(err.lines[1].signal, 'vereino.ops.backup.failed')
    assert.deepEqual({ step: err.lines[1].step, reason: err.lines[1].reason }, { step: 'vault-snapshot', reason })
    assert.deepEqual(pings, ['https://hc-ping.example/abc/fail'])
    assert.doesNotMatch(
      JSON.stringify([...out.lines, ...err.lines]),
      /snapshot-token-value|railway\.internal|permission/,
    )
    assert.deepEqual(fs.readdirSync(dir), ['recipients.txt'])
  })
}

// --- restore --------------------------------------------------------------------------------------------------

test('restore parseArgs reads the Vault options and refuses combinations that make no sense', () => {
  const parsed = parseArgs([
    '--identity',
    'k',
    '--target',
    't',
    '--vault-target',
    'http://v:8200',
    '--vault-object',
    'o',
  ])
  assert.deepEqual(
    { vaultTarget: parsed.vaultTarget, vaultObject: parsed.vaultObject },
    { vaultTarget: 'http://v:8200', vaultObject: 'o' },
  )
  assert.deepEqual(parseArgs(['--identity', 'k', '--target', 't', '--vault-target']), {
    error: '--vault-target needs a value',
  })
  assert.deepEqual(parseArgs(['--identity', 'k', '--target', 't', '--vault-object', 'o']), {
    error: '--vault-object needs --vault-target',
  })
  assert.deepEqual(parseArgs(['--counts-only', '--target', 't', '--vault-target', 'v']), {
    error: '--vault-target cannot be used with --counts-only',
  })
  assert.deepEqual(parseArgs(['--toString', 'x']), { error: 'Unknown argument: --toString' })
})

function restoreSetup(t) {
  const dir = tempDir(t)
  const identity = path.join(dir, 'key.txt')
  fs.writeFileSync(identity, 'AGE-SECRET-KEY-1', { mode: 0o600 })
  fs.chmodSync(identity, 0o600)
  return {
    dir,
    identity,
    args: [
      '--identity',
      identity,
      '--target',
      'postgres://local/restored',
      '--vault-target',
      'http://scratch-vault:8200/',
    ],
  }
}

function messages() {
  const out = []
  const err = []
  return { out, err, log: (line) => out.push(line), logError: (line) => err.push(line) }
}

const restoreEnv = { ...BUCKET_ENV, [VAULT_TOKEN_VARIABLE]: 'hvs.scratch-root' }

// Daily copies of the 18th and 19th, snapshots of the 18th to the 20th.
function bucketWithSnapshots(overrides = () => undefined) {
  return (steps) => {
    const custom = overrides(steps)
    if (custom) return custom
    if (steps[0].args[0] === 'lsjson' && steps[0].args.at(-1).endsWith('/vault'))
      return {
        stdout: listing([
          'vereino-vault-2026-11-18.snap.age',
          'vereino-vault-2026-11-19.snap.age',
          'vereino-vault-2026-11-20.snap.age',
        ]),
      }
    if (steps[0].args[0] === 'lsjson')
      return { stdout: listing(['vereino-2026-11-18.dump.age', 'vereino-2026-11-19.dump.age']) }
    if (steps[0].command === 'psql') return { stdout: 'public.a\t3\n' }
    return {}
  }
}

test('restore: without BACKUP_RESTORE_VAULT_TOKEN --vault-target stops before any command', async (t) => {
  const { args } = restoreSetup(t)
  const { run, calls } = scriptedRun()
  const io = messages()
  assert.equal(await restoreMain({ args, env: BUCKET_ENV, run, ...io }), 1)
  assert.match(io.err[0], /^Missing variable: BACKUP_RESTORE_VAULT_TOKEN/)
  assert.equal(calls.length, 0)
})

test('restore: the snapshot of the dump night is decrypted first and forced into the scratch Vault last', async (t) => {
  const { dir, args, identity } = restoreSetup(t)
  const { run, calls } = scriptedRun(bucketWithSnapshots())
  const vault = recordingFetch(() => new Response(null, { status: 204 }))
  const io = messages()
  const code = await restoreMain({
    args,
    env: { ...restoreEnv, BACKUP_S3_PREFIX: 'prod' },
    run,
    tmpDir: dir,
    fetchImpl: vault.fetchImpl,
    ...io,
  })
  assert.equal(code, 0, io.err.join('\n'))
  assert.deepEqual(
    calls.map((call) => `${call.steps[0].command} ${call.steps[0].args[0]}`),
    [
      'rclone lsjson',
      'rclone copyto',
      'age --decrypt',
      'rclone lsjson',
      'rclone copyto',
      'age --decrypt',
      'pg_restore --no-owner',
      'psql --no-psqlrc',
    ],
  )
  assert.equal(calls[4].steps[0].args[1], ':s3:vereino-backups/prod/vault/vereino-vault-2026-11-19.snap.age')
  assert.deepEqual(calls[5].steps[0].args.slice(0, 2), ['--decrypt', '--identity'])
  assert.equal(calls[5].steps[0].args[2], identity)
  assert.equal(vault.requests.length, 1)
  const [{ url, init }] = vault.requests
  assert.equal(url, 'http://scratch-vault:8200/v1/sys/storage/raft/snapshot-force')
  assert.equal(init.method, 'POST')
  assert.equal(init.headers['X-Vault-Token'], 'hvs.scratch-root')
  assert.equal(Buffer.from(init.body).toString(), 'plaintext')
  assert.ok(init.signal instanceof AbortSignal)
  assert.equal(io.out[1], 'Vault snapshot prod/vault/vereino-vault-2026-11-19.snap.age decrypted')
  assert.deepEqual(JSON.parse(io.out.at(-1)), {
    msg: 'backup.vault.restored',
    object: 'prod/vault/vereino-vault-2026-11-19.snap.age',
    bytes: 'plaintext'.length,
  })
  assert.doesNotMatch(JSON.stringify([calls, io]), /scratch-root/)
  assert.deepEqual(fs.readdirSync(dir), ['key.txt'])
})

test('restore: --vault-object restores the named snapshot without listing vault/', async (t) => {
  const { dir, args } = restoreSetup(t)
  const { run, calls } = scriptedRun(bucketWithSnapshots())
  const vault = recordingFetch(() => new Response(null, { status: 200 }))
  const io = messages()
  const code = await restoreMain({
    args: [
      ...args,
      '--object',
      'monthly/vereino-2026-03.dump.age',
      '--vault-object',
      'vault/vereino-vault-2026-11-20.snap.age',
    ],
    env: restoreEnv,
    run,
    tmpDir: dir,
    fetchImpl: vault.fetchImpl,
    ...io,
  })
  assert.equal(code, 0)
  assert.deepEqual(
    calls.filter((call) => call.steps[0].args[0] === 'lsjson'),
    [],
  )
  assert.equal(calls[2].steps[0].args[1], ':s3:vereino-backups/vault/vereino-vault-2026-11-20.snap.age')
  assert.equal(JSON.parse(io.out.at(-1)).object, 'vault/vereino-vault-2026-11-20.snap.age')
})

const snapshotFailures = [
  [
    'an empty vault folder',
    (steps) => (steps[0].args.at(-1)?.endsWith('/vault') ? { stdout: '[]' } : undefined),
    { object: 'vault', reason: 'no-snapshot' },
  ],
  [
    'a missing vault folder',
    (steps) => (steps[0].args.at(-1)?.endsWith('/vault') ? { code: 3, stderr: 'directory not found' } : undefined),
    { object: 'vault', reason: 'no-snapshot' },
  ],
  [
    'a listing error',
    (steps) => (steps[0].args.at(-1)?.endsWith('/vault') ? { code: 1, stderr: 'AccessDenied' } : undefined),
    { object: 'vault', reason: 'list-failed', detail: 'rclone exited 1: AccessDenied' },
  ],
  [
    'a download error',
    (steps) => (steps[0].args[0] === 'copyto' && steps[0].args[1].includes('/vault/') ? { code: 1 } : undefined),
    { object: 'vault/vereino-vault-2026-11-19.snap.age', reason: 'download-failed', detail: 'rclone exited 1' },
  ],
  [
    'a snapshot the identity does not open',
    (steps) =>
      steps[0].command === 'age' && steps[0].args.at(-1).endsWith('vault.snap.age')
        ? { code: 1, stderr: 'age: error: no identity matched any of the recipients' }
        : undefined,
    {
      object: 'vault/vereino-vault-2026-11-19.snap.age',
      reason: 'decrypt-failed',
      detail: 'age exited 1: age: error: no identity matched any of the recipients',
    },
  ],
]

for (const [name, override, expected] of snapshotFailures) {
  test(`restore: ${name} stops before the database and the scratch Vault are touched`, async (t) => {
    const { dir, args } = restoreSetup(t)
    const { run, calls } = scriptedRun(bucketWithSnapshots(override))
    const vault = recordingFetch(() => new Response(null))
    const io = messages()
    assert.equal(await restoreMain({ args, env: restoreEnv, run, tmpDir: dir, fetchImpl: vault.fetchImpl, ...io }), 1)
    assert.deepEqual(JSON.parse(io.err[0]), {
      msg: 'backup.vault.restore.failed',
      ...expected,
      note: 'no database and no Vault was touched',
    })
    assert.ok(!calls.some((call) => call.steps[0].command === 'pg_restore'))
    assert.equal(vault.requests.length, 0)
    assert.deepEqual(fs.readdirSync(dir), ['key.txt'])
  })
}

const forceFailures = [
  [
    'unreachable',
    () => Promise.reject(new TypeError('fetch failed')),
    { reason: 'vault-unreachable', error: 'TypeError' },
  ],
  [
    'refusing',
    () => new Response('{"errors":["permission denied"]}', { status: 403 }),
    { reason: 'vault-refused', status: 403 },
  ],
]

for (const [name, answer, expected] of forceFailures) {
  test(`restore: a scratch Vault ${name} the snapshot exits 1 with one JSON line`, async (t) => {
    const { dir, args } = restoreSetup(t)
    const { run } = scriptedRun(bucketWithSnapshots())
    const vault = recordingFetch(answer)
    const io = messages()
    assert.equal(await restoreMain({ args, env: restoreEnv, run, tmpDir: dir, fetchImpl: vault.fetchImpl, ...io }), 1)
    assert.deepEqual(
      io.err.map((line) => JSON.parse(line)),
      [{ msg: 'backup.vault.restore.failed', object: 'vault/vereino-vault-2026-11-19.snap.age', ...expected }],
    )
    assert.equal(io.out.at(-1), '1 tables')
    assert.deepEqual(fs.readdirSync(dir), ['key.txt'])
  })
}
