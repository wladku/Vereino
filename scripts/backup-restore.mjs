// Restore drill for the nightly off-site backup (engineering standards S15.7, ENG-TEST-10, issue #464):
// download an encrypted dump from the bucket, decrypt it with the age identity (private key) from the password
// manager, restore it into a PostgreSQL 17 database and print the row count of every table for comparison.
// Decryption completes before any database is contacted, so a wrong key fails without touching the target.
// Procedure and record template: docs/ops/backups.md.
//
//   node scripts/backup-restore.mjs --identity <age key file> --target <database url> [--object <key>]
//       [--vault-target <scratch Vault address> [--vault-object <key>]]
//   node scripts/backup-restore.mjs --counts-only --target <database url>
//
// `--object` is relative to BACKUP_S3_PREFIX (for example `monthly/vereino-2026-11.dump.age`); without it the
// newest daily copy is restored.
// `--vault-target` also restores a key-store snapshot (key store spec DD-K10, J-K03, #740) into a scratch Vault with
// the token in BACKUP_RESTORE_VAULT_TOKEN (never an argument): by default the first `vault/` snapshot dated on or
// after the dump's day, else the newest. It is downloaded and decrypted with the same identity before the database
// or the scratch Vault is contacted, then sent to `sys/storage/raft/snapshot-force`; its outcome is one JSON line.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  BUCKET_VARIABLES,
  DAILY_DIR,
  VAULT_DIR,
  failures,
  latestDaily,
  missingVariables,
  objectKey,
  parseListing,
  rcloneEnv,
  remotePath,
  runPipeline,
  snapshotForDump,
  vaultUrl,
} from './backup-common.mjs'

export const USAGE =
  'Usage: node scripts/backup-restore.mjs --identity <age key file> --target <database url> [--object <key>]\n' +
  '           [--vault-target <scratch Vault address> [--vault-object <key>]]\n' +
  '       node scripts/backup-restore.mjs --counts-only --target <database url>'

export const VAULT_TOKEN_VARIABLE = 'BACKUP_RESTORE_VAULT_TOKEN'
export const SNAPSHOT_FORCE_PATH = '/v1/sys/storage/raft/snapshot-force'
export const VAULT_TIMEOUT_MS = 10 * 60 * 1000

const VALUE_OPTIONS = {
  '--identity': 'identity',
  '--target': 'target',
  '--object': 'object',
  '--vault-target': 'vaultTarget',
  '--vault-object': 'vaultObject',
}

// Row count of every table outside the system schemas, as `schema.table<TAB>count` lines in name order.
export const COUNTS_SQL = `select format('%I.%I', table_schema, table_name) || chr(9) ||
  (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text
from information_schema.tables
where table_type = 'BASE TABLE' and table_schema not in ('pg_catalog', 'information_schema')
order by table_schema, table_name`

export function parseArgs(args) {
  const options = {
    identity: null,
    target: null,
    object: null,
    vaultTarget: null,
    vaultObject: null,
    countsOnly: false,
  }
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]
    if (arg === '--counts-only') options.countsOnly = true
    else if (Object.hasOwn(VALUE_OPTIONS, arg)) {
      const value = args[index + 1]
      if (!value || value.startsWith('--')) return { error: `${arg} needs a value` }
      options[VALUE_OPTIONS[arg]] = value
      index += 1
    } else return { error: `Unknown argument: ${arg}` }
  }
  if (!options.target) return { error: '--target is required' }
  if (options.countsOnly && options.vaultTarget) return { error: '--vault-target cannot be used with --counts-only' }
  if (!options.countsOnly && !options.identity) return { error: '--identity is required' }
  if (options.vaultObject && !options.vaultTarget) return { error: '--vault-object needs --vault-target' }
  return options
}

// `schema.table<TAB>count` lines → `{ table: count }`.
export function parseCounts(stdout) {
  const counts = {}
  for (const line of stdout.split('\n')) {
    const [table, count] = line.split('\t')
    if (table && count !== undefined) counts[table] = Number(count)
  }
  return counts
}

export async function tableCounts(run, target, env) {
  const result = await run(
    [
      {
        command: 'psql',
        args: [
          '--no-psqlrc',
          '--tuples-only',
          '--no-align',
          '--set=ON_ERROR_STOP=1',
          `--dbname=${target}`,
          '--command',
          COUNTS_SQL,
        ],
        env,
      },
    ],
    { capture: true },
  )
  return result.ok ? { counts: parseCounts(result.stdout) } : { failed: failures(result) }
}

function printCounts(log, counts) {
  const tables = Object.keys(counts)
  for (const table of tables) log(`${table}\t${String(counts[table])}`)
  log(`${String(tables.length)} tables`)
}

function describe(failed) {
  return failed
    .map((entry) => `${entry.step} exited ${String(entry.exitCode)}${entry.detail ? `: ${entry.detail}` : ''}`)
    .join('; ')
}

// Picks, downloads and decrypts the Vault snapshot for the dump `dumpKey` into `workDir`. Contacts only the bucket.
async function prepareSnapshot({ run, s3, bucket, prefix, vaultObject, dumpKey, identity, workDir, toolEnv }) {
  let key = vaultObject ? objectKey(prefix, vaultObject) : null
  if (!key) {
    const folder = objectKey(prefix, VAULT_DIR)
    const listing = await run(
      [{ command: 'rclone', args: ['lsjson', '--files-only', remotePath(bucket, folder)], env: s3 }],
      { capture: true },
    )
    // rclone exits 3 for a folder that holds no object yet.
    if (!listing.ok && listing.results[0].code !== 3)
      return { object: folder, reason: 'list-failed', detail: describe(failures(listing)) }
    const name = listing.ok ? snapshotForDump(parseListing(listing.stdout), dumpKey) : null
    if (!name) return { object: folder, reason: 'no-snapshot' }
    key = `${folder}/${name}`
  }
  const encrypted = path.join(workDir, 'vault.snap.age')
  const download = await run([{ command: 'rclone', args: ['copyto', remotePath(bucket, key), encrypted], env: s3 }])
  if (!download.ok) return { object: key, reason: 'download-failed', detail: describe(failures(download)) }
  const file = path.join(workDir, 'vault.snap')
  const decrypt = await run([
    { command: 'age', args: ['--decrypt', '--identity', identity, '--output', file, encrypted], env: toolEnv },
  ])
  if (!decrypt.ok) return { object: key, reason: 'decrypt-failed', detail: describe(failures(decrypt)) }
  return { object: key, file }
}

// Sends the decrypted snapshot to the scratch Vault. Only the response status is reported, never a body or the token.
async function forceSnapshot({ target, token, file, fetchImpl, timeoutMs }) {
  const bytes = fs.readFileSync(file)
  let response
  try {
    response = await fetchImpl(vaultUrl(target, SNAPSHOT_FORCE_PATH), {
      method: 'POST',
      headers: { 'X-Vault-Token': token, 'Content-Type': 'application/octet-stream' },
      body: bytes,
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (error) {
    return { reason: 'vault-unreachable', error: error.name }
  }
  if (!response.ok) return { reason: 'vault-refused', status: response.status }
  return { bytes: bytes.length }
}

function vaultLine(fields) {
  return JSON.stringify({ msg: fields.reason ? 'backup.vault.restore.failed' : 'backup.vault.restored', ...fields })
}

export async function main({
  args = process.argv.slice(2),
  env = process.env,
  log = console.log,
  logError = console.error,
  run = runPipeline,
  tmpDir = os.tmpdir(),
  fetchImpl = fetch,
  vaultTimeoutMs = VAULT_TIMEOUT_MS,
} = {}) {
  const options = parseArgs(args)
  if (options.error) {
    logError(options.error)
    logError(USAGE)
    return 2
  }
  const toolEnv = { PATH: env.PATH ?? '/usr/local/bin:/usr/bin:/bin', HOME: env.HOME ?? '/tmp' }
  if (options.countsOnly) {
    const counted = await tableCounts(run, options.target, toolEnv)
    if (counted.failed) {
      logError(`Counting rows failed: ${describe(counted.failed)}`)
      return 1
    }
    printCounts(log, counted.counts)
    return 0
  }
  const missing = missingVariables(env, BUCKET_VARIABLES)
  if (missing.length > 0) {
    logError(`Missing variable: ${missing.join(', ')}`)
    return 1
  }
  if (!fs.existsSync(options.identity)) {
    logError(`Identity file not found: ${options.identity}`)
    return 1
  }
  if (options.vaultTarget && missingVariables(env, [VAULT_TOKEN_VARIABLE]).length > 0) {
    logError(`Missing variable: ${VAULT_TOKEN_VARIABLE} (the scratch Vault's token, needed by --vault-target)`)
    return 1
  }

  const s3 = rcloneEnv(env)
  const bucket = env.BACKUP_S3_BUCKET
  const workDir = fs.mkdtempSync(path.join(tmpDir, 'vereino-restore-'))
  fs.chmodSync(workDir, 0o700)
  try {
    let key = options.object ? objectKey(env.BACKUP_S3_PREFIX, options.object) : null
    if (!key) {
      const folder = objectKey(env.BACKUP_S3_PREFIX, DAILY_DIR)
      const listing = await run(
        [{ command: 'rclone', args: ['lsjson', '--files-only', remotePath(bucket, folder)], env: s3 }],
        {
          capture: true,
        },
      )
      const latest = listing.ok ? latestDaily(parseListing(listing.stdout)) : null
      if (!latest) {
        logError(`No daily backup found in ${folder}${listing.ok ? '' : `: ${describe(failures(listing))}`}`)
        return 1
      }
      key = `${folder}/${latest}`
    }
    log(`Restoring ${key}`)

    const encrypted = path.join(workDir, 'backup.dump.age')
    const download = await run([{ command: 'rclone', args: ['copyto', remotePath(bucket, key), encrypted], env: s3 }])
    if (!download.ok) {
      logError(`Download of ${key} failed: ${describe(failures(download))}`)
      return 1
    }

    const plain = path.join(workDir, 'backup.dump')
    const decrypt = await run([
      {
        command: 'age',
        args: ['--decrypt', '--identity', options.identity, '--output', plain, encrypted],
        env: toolEnv,
      },
    ])
    if (!decrypt.ok) {
      logError(
        `Decryption failed: the identity ${options.identity} does not open ${key} (wrong key or damaged file). ` +
          `No database was touched. ${describe(failures(decrypt))}`,
      )
      return 1
    }

    let snapshot = null
    if (options.vaultTarget) {
      snapshot = await prepareSnapshot({
        run,
        s3,
        bucket,
        prefix: env.BACKUP_S3_PREFIX,
        vaultObject: options.vaultObject,
        dumpKey: key,
        identity: options.identity,
        workDir,
        toolEnv,
      })
      if (snapshot.reason) {
        logError(vaultLine({ ...snapshot, note: 'no database and no Vault was touched' }))
        return 1
      }
      log(`Vault snapshot ${snapshot.object} decrypted`)
    }

    const restore = await run([
      {
        command: 'pg_restore',
        args: ['--no-owner', '--no-privileges', '--exit-on-error', `--dbname=${options.target}`, plain],
        env: toolEnv,
      },
    ])
    if (!restore.ok) {
      logError(`pg_restore failed: ${describe(failures(restore))}`)
      return 1
    }
    const counted = await tableCounts(run, options.target, toolEnv)
    if (counted.failed) {
      logError(`Restored, but counting rows failed: ${describe(counted.failed)}`)
      return 1
    }
    log(`Restored ${key}. Row counts:`)
    printCounts(log, counted.counts)
    if (!snapshot) return 0
    const forced = await forceSnapshot({
      target: options.vaultTarget,
      token: env[VAULT_TOKEN_VARIABLE],
      file: snapshot.file,
      fetchImpl,
      timeoutMs: vaultTimeoutMs,
    })
    if (forced.reason) {
      logError(vaultLine({ object: snapshot.object, ...forced }))
      return 1
    }
    log(vaultLine({ object: snapshot.object, ...forced }))
    return 0
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true })
  }
}

/* node:coverage ignore next 3 */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main()
}
