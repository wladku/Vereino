// End-to-end restore drill of the off-site backup (ENG-TEST-10, issue #464), run by `yarn test:backup`.
// It builds the job image `docker/backup/Dockerfile`, starts PostgreSQL 17 with seed data and an S3-compatible
// server (Versity S3 Gateway) in Testcontainers, and runs the real scripts with the real pg_dump, age and rclone:
//   - the dump job uploads an encrypted dump; a restore into a fresh database reproduces every table's row count;
//   - a wrong key fails with a clear message and leaves the target database untouched;
//   - without bucket credentials the job exits non-zero and logs only the missing variable names;
//   - the job pings the E18-S04 backup heartbeat (#519): `<url>` after a successful dump, `<url>/fail` after a failed
//     one, against a recording HTTP server on the drill network;
//   - the key-store snapshot (#924, key store spec DD-K10, J-K03): a club's data-encryption key is created in a Vault
//     container built like production through the platform's own Vault KMS, a club row is encrypted with it, the job
//     uploads the Raft snapshot with the dump, and a restore with `--vault-target` brings back the database and the
//     key into a scratch Vault that never held it, so the restored row decrypts; without a snapshot in the bucket the
//     restore fails with `no-snapshot` and touches no database and no Vault.
// Not part of `test:scripts` (it needs Docker); the unit tests in `backup.test.mjs` hold the coverage.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { HashicorpVaultKmsService } from '@open-mercato/shared/lib/encryption/kms'
import { decryptWithAesGcmStrict, encryptWithAesGcm } from '@open-mercato/shared/lib/encryption/aes'
import { GenericContainer, Network, Wait } from 'testcontainers'
import { DEFAULT_POSTGRES_IMAGE } from '../vereino-ephemeral.mjs'
import { setupVault, startVault, vaultCall, waitForVaultActive } from '../vereino-ephemeral-vault.mjs'
import { REPO_ROOT } from '../vereino-paths.mjs'

const IMAGE = 'vereino-backup:drill'
const S3_IMAGE = 'versity/versitygw:v1.11.0@sha256:8319a530d08d537426e2f855bae5280709795dc73a3f0c347973ef915d6343c5'
const SOURCE_URL = 'postgres://vereino:secret@db:5432/vereino_test'
const urlOf = (database) => `postgres://vereino:secret@db:5432/${database}`
const BUCKET = {
  BACKUP_S3_BUCKET: 'vereino-backups',
  BACKUP_S3_ENDPOINT: 'http://s3:7070',
  BACKUP_S3_ACCESS_KEY_ID: 'drill-access',
  BACKUP_S3_SECRET_ACCESS_KEY: 'drill-secret-key',
  BACKUP_S3_REGION: 'us-east-1',
  BACKUP_S3_PREFIX: 'drill',
}

const SEED_SQL = `
create extension if not exists vector;
create schema club;
create table club.members (id serial primary key, name text not null, joined date not null default current_date);
insert into club.members (name) select 'member ' || n from generate_series(1, 137) as n;
create table public.payments (id bigserial primary key, member_id int references club.members(id), amount numeric(10,2), embedding vector(3));
insert into public.payments (member_id, amount, embedding) select (n % 137) + 1, n * 1.5, '[1,2,3]' from generate_series(1, 412) as n;
create table public.empty_table (id int);
create table club.member_contacts (id serial primary key, tenant_id uuid not null, email text not null);
`

// The club whose key lives in Vault, and the plaintext of its one encrypted row (test values only).
const CLUB_TENANT = '7a1c3e52-9d0b-4f6e-8a21-5c4b3d2e1f00'
const CLUB_EMAIL = 'ada.drill@example.org'
const SOURCE_VAULT = 'http://vault:8200'
const SCRATCH_VAULT = 'http://scratch-vault:8200'
const NO_VAULT_PREFIX = 'drill-novault'

const state = { keysDir: '', network: null, containers: [] }

// A recording heartbeat monitor: every request path is kept, `GET /seen` returns them as JSON.
const HEARTBEAT_SERVER = `
const seen = []
require('node:http')
  .createServer((request, response) => {
    if (request.url === '/seen') return response.end(JSON.stringify(seen))
    seen.push(request.url)
    response.end('OK')
  })
  .listen(8080, () => console.log('heartbeat listening'))
`
const HEARTBEAT = { VEREINO_OPS_BACKUP_HEARTBEAT_URL: 'http://heartbeat:8080/ping/drill-check' }

async function heartbeatsSeen() {
  const response = await fetch(`http://${state.heartbeat.getHost()}:${state.heartbeat.getMappedPort(8080)}/seen`)
  return response.json()
}

function docker(args, { input } = {}) {
  const result = spawnSync('docker', args, { encoding: 'utf8', input, maxBuffer: 64 * 1024 * 1024 })
  return { code: result.status ?? 1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' }
}

// Runs the job image on the drill network with the given environment; keys are mounted read-only at /keys.
function job(env, command = []) {
  const flags = Object.entries(env).flatMap(([name, value]) => ['-e', `${name}=${value}`])
  return docker([
    'run',
    '--rm',
    '--network',
    state.network.getName(),
    '-v',
    `${state.keysDir}:/keys:ro`,
    ...flags,
    IMAGE,
    ...command,
  ])
}

function restore(args, env = {}) {
  return job({ ...BUCKET, ...env }, ['node', 'scripts/backup-restore.mjs', ...args])
}

function jsonLines(text) {
  return text
    .trim()
    .split('\n')
    .filter((line) => line.startsWith('{'))
    .map((line) => JSON.parse(line))
}

async function psqlValue(database, sql) {
  const result = await state.db.exec([
    'psql',
    '-v',
    'ON_ERROR_STOP=1',
    '-tA',
    '-U',
    'vereino',
    '-d',
    database,
    '-c',
    sql,
  ])
  assert.equal(result.exitCode, 0, result.output)
  return result.output.trim()
}

function counts(stdout) {
  return Object.fromEntries(
    stdout
      .split('\n')
      .filter((line) => line.includes('\t'))
      .map((line) => line.split('\t'))
      .map(([table, count]) => [table, Number(count)]),
  )
}

function keyPair() {
  const generated = job({}, ['age-keygen'])
  assert.equal(generated.code, 0, generated.stderr)
  const publicKey = /public key: (age1\S+)/i.exec(`${generated.stdout}\n${generated.stderr}`)[1]
  return { publicKey, identity: generated.stdout }
}

before(async () => {
  const build = docker([
    'build',
    '--quiet',
    '-t',
    IMAGE,
    '-f',
    path.join(REPO_ROOT, 'docker', 'backup', 'Dockerfile'),
    REPO_ROOT,
  ])
  assert.equal(build.code, 0, build.stderr)
  state.network = await new Network().start()
  const db = await new GenericContainer(DEFAULT_POSTGRES_IMAGE)
    .withNetwork(state.network)
    .withNetworkAliases('db')
    .withEnvironment({ POSTGRES_DB: 'vereino_test', POSTGRES_USER: 'vereino', POSTGRES_PASSWORD: 'secret' })
    .withWaitStrategy(Wait.forLogMessage(/database system is ready to accept connections/, 2))
    .start()
  state.containers.push(db)
  const s3 = await new GenericContainer(S3_IMAGE)
    .withNetwork(state.network)
    .withNetworkAliases('s3')
    .withCommand([
      '--access',
      BUCKET.BACKUP_S3_ACCESS_KEY_ID,
      '--secret',
      BUCKET.BACKUP_S3_SECRET_ACCESS_KEY,
      '--port',
      ':7070',
      'posix',
      '--nometa',
      '/tmp',
    ])
    .withExposedPorts(7070)
    .withWaitStrategy(Wait.forListeningPorts())
    .start()
  state.containers.push(s3)
  state.db = db
  state.heartbeat = await new GenericContainer(IMAGE)
    .withNetwork(state.network)
    .withNetworkAliases('heartbeat')
    .withCommand(['node', '-e', HEARTBEAT_SERVER])
    .withExposedPorts(8080)
    .withWaitStrategy(Wait.forLogMessage(/heartbeat listening/))
    .start()
  state.containers.push(state.heartbeat)

  const seeded = await db.exec(['psql', '-v', 'ON_ERROR_STOP=1', '-U', 'vereino', '-d', 'vereino_test', '-c', SEED_SQL])
  assert.equal(seeded.exitCode, 0, seeded.output)
  for (const database of ['restored', 'restored_keys', 'untouched']) {
    const created = await db.exec(['createdb', '-U', 'vereino', database])
    assert.equal(created.exitCode, 0, created.output)
  }

  // The production key store: a club's key is created through the platform's Vault KMS with the app token, exactly
  // as the app does in `vault` mode, and a club row is encrypted with it in the platform's AES-GCM format.
  const sourceVault = await startVault({ network: state.network, alias: 'vault' })
  state.containers.push(sourceVault)
  state.vault = await setupVault({ addr: sourceVault.addr })
  const dek = await new HashicorpVaultKmsService({
    vaultAddr: sourceVault.addr,
    vaultToken: state.vault.appToken,
  }).createTenantDek(CLUB_TENANT)
  assert.ok(dek?.key, 'the source Vault stored no key for the club')
  state.clubKey = dek.key
  const encrypted = encryptWithAesGcm(CLUB_EMAIL, dek.key).value
  const inserted = await db.exec([
    'psql',
    '-v',
    'ON_ERROR_STOP=1',
    '-U',
    'vereino',
    '-d',
    'vereino_test',
    '-c',
    `insert into club.member_contacts (tenant_id, email) values ('${CLUB_TENANT}', '${encrypted}')`,
  ])
  assert.equal(inserted.exitCode, 0, inserted.output)

  // The scratch Vault of the drill: a fresh node with one throw-away share that never held the club's key.
  const scratchVault = await startVault({ network: state.network, alias: 'scratch-vault' })
  state.containers.push(scratchVault)
  const init = await vaultCall(fetch, scratchVault.addr, 'PUT', 'sys/init', {
    body: { secret_shares: 1, secret_threshold: 1 },
  })
  await vaultCall(fetch, scratchVault.addr, 'PUT', 'sys/unseal', { body: { key: init.keys_base64[0] } })
  await waitForVaultActive({ addr: scratchVault.addr })
  state.scratch = { addr: scratchVault.addr, rootToken: init.root_token }

  state.keysDir = fs.mkdtempSync(path.join(os.tmpdir(), 'backup-drill-'))
  fs.chmodSync(state.keysDir, 0o755)
  const right = keyPair()
  const wrong = keyPair()
  fs.writeFileSync(path.join(state.keysDir, 'recipients.txt'), `# drill\n${right.publicKey}\n`, { mode: 0o644 })
  fs.writeFileSync(path.join(state.keysDir, 'identity.txt'), right.identity, { mode: 0o644 })
  fs.writeFileSync(path.join(state.keysDir, 'wrong-identity.txt'), wrong.identity, { mode: 0o644 })

  const bucket = job(
    {
      RCLONE_CONFIG: '/dev/null',
      RCLONE_S3_PROVIDER: 'Other',
      RCLONE_S3_ENDPOINT: BUCKET.BACKUP_S3_ENDPOINT,
      RCLONE_S3_ACCESS_KEY_ID: BUCKET.BACKUP_S3_ACCESS_KEY_ID,
      RCLONE_S3_SECRET_ACCESS_KEY: BUCKET.BACKUP_S3_SECRET_ACCESS_KEY,
      RCLONE_S3_REGION: BUCKET.BACKUP_S3_REGION,
      RCLONE_S3_FORCE_PATH_STYLE: 'true',
    },
    ['rclone', 'mkdir', `:s3:${BUCKET.BACKUP_S3_BUCKET}`],
  )
  assert.equal(bucket.code, 0, bucket.stderr)
})

after(async () => {
  for (const container of state.containers.reverse()) await container.stop()
  await state.network?.stop()
  if (state.keysDir) fs.rmSync(state.keysDir, { recursive: true, force: true })
})

// After `snapshot-force` the scratch node seals within seconds (the restored keyring is not the one it was unsealed
// with); polls until the node is active and accepts the production app token, unsealing with the production share
// whenever it reports sealed.
async function unsealWithProductionShare(addr, unsealKey, appToken) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const health = await fetch(`${addr}/v1/sys/health`).catch(() => null)
    if (health?.status === 200) {
      const self = await fetch(`${addr}/v1/auth/token/lookup-self`, { headers: { 'X-Vault-Token': appToken } })
      if (self.status === 200) return
    }
    const body = health ? await health.json().catch(() => ({})) : {}
    if (body.sealed) await vaultCall(fetch, addr, 'PUT', 'sys/unseal', { body: { key: unsealKey } })
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error('[internal] the scratch Vault did not become active after the restore')
}

function vaultSnapshotEnv() {
  return { BACKUP_VAULT_ADDR: SOURCE_VAULT, BACKUP_VAULT_TOKEN: state.vault.snapshotToken }
}

test('ENG-TEST-10 the nightly dump restores into a fresh database with equal row counts', async () => {
  const dump = job({
    ...BUCKET,
    ...HEARTBEAT,
    ...vaultSnapshotEnv(),
    DATABASE_URL: SOURCE_URL,
    BACKUP_AGE_RECIPIENTS_FILE: '/keys/recipients.txt',
  })
  assert.equal(dump.code, 0, dump.stderr)
  assert.deepEqual(await heartbeatsSeen(), ['/ping/drill-check'])
  assert.match(dump.stdout, /"signal":"vereino\.ops\.backup\.succeeded"/)
  assert.doesNotMatch(dump.stdout + dump.stderr, /drill-check/)
  const lines = dump.stdout
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  const succeeded = lines.find((line) => line.msg === 'backup.dump.succeeded')
  assert.ok(succeeded, dump.stdout)
  assert.match(succeeded.key, /^drill\/daily\/vereino-\d{4}-\d{2}-\d{2}\.dump\.age$/)
  assert.match(succeeded.monthlyKey, /^drill\/monthly\/vereino-\d{4}-\d{2}\.dump\.age$/)
  assert.ok(succeeded.bytes > 0)
  assert.doesNotMatch(dump.stdout + dump.stderr, /secret@|drill-secret-key|member 1/)
  const snapshot = lines.find((line) => line.msg === 'backup.vault.succeeded')
  assert.ok(snapshot, dump.stdout)
  assert.match(snapshot.key, /^drill\/vault\/vereino-vault-\d{4}-\d{2}-\d{2}\.snap\.age$/)
  assert.ok(snapshot.bytes > 0)
  assert.ok(!(dump.stdout + dump.stderr).includes(state.vault.snapshotToken), 'the snapshot token was logged')

  // A second run on the same day replaces the daily copy and keeps the existing monthly copy.
  const again = job({
    ...BUCKET,
    ...vaultSnapshotEnv(),
    DATABASE_URL: SOURCE_URL,
    BACKUP_AGE_RECIPIENTS_FILE: '/keys/recipients.txt',
  })
  assert.equal(again.code, 0, again.stderr)
  const againLines = again.stdout
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  assert.equal(againLines.find((line) => line.msg === 'backup.dump.succeeded').monthlyKey, null)

  const source = restore(['--counts-only', '--target', SOURCE_URL])
  assert.equal(source.code, 0, source.stderr)
  const expected = counts(source.stdout)
  assert.deepEqual(expected, {
    'club.member_contacts': 1,
    'club.members': 137,
    'public.empty_table': 0,
    'public.payments': 412,
  })

  const restored = restore(['--identity', '/keys/identity.txt', '--target', urlOf('restored')])
  assert.equal(restored.code, 0, restored.stderr)
  assert.match(restored.stdout, /^Restoring drill\/daily\/vereino-/)
  assert.deepEqual(counts(restored.stdout), expected)
  assert.doesNotMatch(restored.stdout + restored.stderr, /secret@/)
})

test('#924 a restore with the Vault snapshot brings back the club key, so the restored club data decrypts', async () => {
  const scratchKms = () =>
    new HashicorpVaultKmsService({ vaultAddr: state.scratch.addr, vaultToken: state.vault.appToken })
  // Before the restore the scratch Vault knows neither the production app token nor the club's key.
  const unknown = await fetch(`${state.scratch.addr}/v1/secret/data/tenant_key_${CLUB_TENANT}`, {
    headers: { 'X-Vault-Token': state.vault.appToken },
  })
  assert.equal(unknown.status, 403)
  assert.equal(await scratchKms().getTenantDek(CLUB_TENANT), null)

  const restored = restore(
    ['--identity', '/keys/identity.txt', '--target', urlOf('restored_keys'), '--vault-target', SCRATCH_VAULT],
    { BACKUP_RESTORE_VAULT_TOKEN: state.scratch.rootToken },
  )
  assert.equal(restored.code, 0, restored.stderr)
  assert.equal(counts(restored.stdout)['club.member_contacts'], 1)
  const line = jsonLines(restored.stdout).find((entry) => entry.msg === 'backup.vault.restored')
  assert.ok(line, restored.stdout)
  assert.match(line.object, /^drill\/vault\/vereino-vault-\d{4}-\d{2}-\d{2}\.snap\.age$/)
  assert.ok(line.bytes > 0)
  assert.ok(!(restored.stdout + restored.stderr).includes(state.scratch.rootToken), 'the scratch token was logged')

  // The scratch Vault now holds the production keyring: it may seal after the restore, and only the production share
  // opens it (docs/ops/backups.md, step 4).
  await unsealWithProductionShare(state.scratch.addr, state.vault.unsealKey, state.vault.appToken)
  const key = await scratchKms().getTenantDek(CLUB_TENANT)
  assert.equal(key?.key, state.clubKey)
  const stored = await psqlValue(
    'restored_keys',
    `select email from club.member_contacts where tenant_id = '${CLUB_TENANT}'`,
  )
  assert.notEqual(stored, CLUB_EMAIL)
  assert.equal(decryptWithAesGcmStrict(stored, key.key), CLUB_EMAIL)
})

test('#924 without a Vault snapshot in the bucket the restore fails and touches no database and no Vault', () => {
  // An environment still in `derived` mode: the dump runs, the snapshot is skipped.
  const dump = job({
    ...BUCKET,
    BACKUP_S3_PREFIX: NO_VAULT_PREFIX,
    DATABASE_URL: SOURCE_URL,
    BACKUP_AGE_RECIPIENTS_FILE: '/keys/recipients.txt',
  })
  assert.equal(dump.code, 0, dump.stderr)
  assert.ok(
    jsonLines(dump.stdout).some((line) => line.msg === 'backup.vault.skipped'),
    dump.stdout,
  )

  const failed = restore(
    ['--identity', '/keys/identity.txt', '--target', urlOf('untouched'), '--vault-target', SCRATCH_VAULT],
    { BACKUP_S3_PREFIX: NO_VAULT_PREFIX, BACKUP_RESTORE_VAULT_TOKEN: state.scratch.rootToken },
  )
  assert.equal(failed.code, 1)
  const [line] = jsonLines(failed.stderr)
  assert.equal(line.msg, 'backup.vault.restore.failed')
  assert.equal(line.reason, 'no-snapshot')
  assert.equal(line.object, `${NO_VAULT_PREFIX}/vault`)
  const untouched = restore(['--counts-only', '--target', urlOf('untouched')])
  assert.equal(untouched.code, 0, untouched.stderr)
  assert.match(untouched.stdout, /^0 tables$/m)
})

test('a wrong key fails with a clear message and touches no database', () => {
  const failed = restore(['--identity', '/keys/wrong-identity.txt', '--target', urlOf('untouched')])
  assert.equal(failed.code, 1)
  assert.match(failed.stderr, /Decryption failed: .*No database was touched\./)
  const untouched = restore(['--counts-only', '--target', urlOf('untouched')])
  assert.equal(untouched.code, 0, untouched.stderr)
  assert.match(untouched.stdout, /^0 tables$/m)
})

test('without bucket credentials the job exits non-zero, logs only the missing variable names and pings /fail', async () => {
  const earlier = await heartbeatsSeen()
  const missing = job({ ...HEARTBEAT, DATABASE_URL: SOURCE_URL, BACKUP_S3_BUCKET: BUCKET.BACKUP_S3_BUCKET })
  assert.notEqual(missing.code, 0)
  assert.equal(missing.stdout, '')
  const [failed, signal, ...rest] = missing.stderr
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  assert.deepEqual(rest, [])
  assert.equal(signal.signal, 'vereino.ops.backup.failed')
  assert.equal(signal.step, 'missing-variable')
  assert.deepEqual((await heartbeatsSeen()).slice(earlier.length), ['/ping/drill-check/fail'])
  assert.doesNotMatch(missing.stderr, /drill-check/)
  assert.deepEqual(failed, {
    level: 'error',
    job: 'backup:dump',
    msg: 'backup.dump.failed',
    reason: 'missing-variable',
    variables: ['BACKUP_S3_ENDPOINT', 'BACKUP_S3_ACCESS_KEY_ID', 'BACKUP_S3_SECRET_ACCESS_KEY'],
  })
})
