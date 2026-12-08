// Shared helpers of the off-site backup job (`backup-dump.mjs`) and the restore drill (`backup-restore.mjs`),
// engineering standards S15.7, ENG-TEST-10, issue #464. Both scripts run inside the job image
// `docker/backup/Dockerfile`, which provides `pg_dump`/`pg_restore`/`psql` 17, `age` and `rclone`: no npm
// dependency is involved. Nothing here logs a connection string, a credential or a row of data.
import { spawn } from 'node:child_process'
import path from 'node:path'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'

export const REPO_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// The age public key(s) the dump is encrypted to. The private key lives only in the password managers of the
// owner and a second person (ENG-Q-04), never in Railway or in this repository.
export const DEFAULT_RECIPIENTS_FILE = path.join(REPO_DIR, 'docker', 'backup', 'age-recipients.txt')

export const BUCKET_VARIABLES = [
  'BACKUP_S3_BUCKET',
  'BACKUP_S3_ENDPOINT',
  'BACKUP_S3_ACCESS_KEY_ID',
  'BACKUP_S3_SECRET_ACCESS_KEY',
]

export const DAILY_DIR = 'daily'
export const MONTHLY_DIR = 'monthly'
export const DAILY_KEEP = 30
export const MONTHLY_KEEP = 12
// Vault snapshots (key store spec DD-K10, #740): daily only, 30 days, so a deleted club's key survives in snapshots
// for at most 30 days while every daily dump still has the snapshot of its night.
export const VAULT_DIR = 'vault'
export const VAULT_KEEP = 30
// Uploaded files (VPS spec DD-H15, Q-H06, #956): one tar of the attachments volume per day, 30 days.
export const FILES_DIR = 'files'
export const FILES_KEEP = 30
const DAILY_NAME = /^vereino-\d{4}-\d{2}-\d{2}\.dump\.age$/
const MONTHLY_NAME = /^vereino-\d{4}-\d{2}\.dump\.age$/
const VAULT_NAME = /^vereino-vault-(\d{4}-\d{2}-\d{2})\.snap\.age$/
const FILES_NAME = /^vereino-files-(\d{4}-\d{2}-\d{2})\.tar\.age$/
const DUMP_DATE = /(?:^|\/)vereino-(\d{4}-\d{2})(-\d{2})?\.dump\.age$/
const STDERR_LIMIT = 4096

// Names of the required variables that are unset or blank, in the given order.
export function missingVariables(env, names) {
  return names.filter((name) => !env[name] || env[name].trim() === '')
}

// The bucket settings as rclone environment for an on-the-fly `:s3:` remote, so no rclone config file holds
// the credentials. The bucket already exists (owner action), so rclone never tries to create it.
export function rcloneEnv(env) {
  const region = env.BACKUP_S3_REGION ? { RCLONE_S3_REGION: env.BACKUP_S3_REGION } : {}
  return {
    PATH: env.PATH ?? '/usr/local/bin:/usr/bin:/bin',
    HOME: env.HOME ?? '/tmp',
    RCLONE_CONFIG: '/dev/null',
    RCLONE_S3_PROVIDER: 'Other',
    RCLONE_S3_ENDPOINT: env.BACKUP_S3_ENDPOINT,
    RCLONE_S3_ACCESS_KEY_ID: env.BACKUP_S3_ACCESS_KEY_ID,
    RCLONE_S3_SECRET_ACCESS_KEY: env.BACKUP_S3_SECRET_ACCESS_KEY,
    RCLONE_S3_FORCE_PATH_STYLE: 'true',
    RCLONE_S3_NO_CHECK_BUCKET: 'true',
    ...region,
  }
}

// A Vault API URL: the address (`http://vault.railway.internal:8200`, a trailing slash allowed) plus `apiPath`.
export function vaultUrl(addr, apiPath) {
  return `${addr.trim().replace(/\/+$/, '')}${apiPath}`
}

// `prefix` is an optional folder inside the bucket (`BACKUP_S3_PREFIX`), with or without slashes.
export function objectKey(prefix, ...parts) {
  const cleaned = (prefix ?? '').split('/').filter(Boolean)
  return [...cleaned, ...parts].join('/')
}

export function remotePath(bucket, key) {
  return `:s3:${bucket}/${key}`
}

// File names of the copies written on `now` (UTC): one daily copy per day, one monthly copy per month, one Vault
// snapshot and one files archive per day.
export function backupNames(now) {
  const iso = now.toISOString()
  return {
    daily: `vereino-${iso.slice(0, 10)}.dump.age`,
    monthly: `vereino-${iso.slice(0, 7)}.dump.age`,
    vault: `vereino-vault-${iso.slice(0, 10)}.snap.age`,
    files: `vereino-files-${iso.slice(0, 10)}.tar.age`,
  }
}

// The copies beyond the newest `keep` ones. Only files named by `backupNames` are ever considered, so anything
// else in the bucket is left alone. Dated names sort chronologically. `kind` is `daily`, `monthly`, `vault` or `files`.
export function expiredBackups(names, { kind, keep }) {
  const pattern = { daily: DAILY_NAME, monthly: MONTHLY_NAME, vault: VAULT_NAME, files: FILES_NAME }[kind]
  const ours = names.filter((name) => pattern.test(name)).sort()
  return ours.slice(0, Math.max(0, ours.length - keep))
}

// The newest daily copy, or null.
export function latestDaily(names) {
  const ours = names.filter((name) => DAILY_NAME.test(name)).sort()
  return ours.length > 0 ? ours[ours.length - 1] : null
}

// The dated copy (`pattern` captures its day) that belongs to the dump `dumpKey`: the first one taken on or after the
// dump's day (a monthly copy counts from the first of its month), because the job writes it after the dump of the
// same night. Without one — a monthly dump older than the kept copies, or a dump name that carries no date — the
// newest. Null when there is no copy at all.
function archiveForDump(names, dumpKey, pattern) {
  const archives = names
    .map((name) => pattern.exec(name))
    .filter(Boolean)
    .sort((a, b) => a[1].localeCompare(b[1]))
  if (archives.length === 0) return null
  const dated = DUMP_DATE.exec(dumpKey)
  const day = dated ? `${dated[1]}${dated[2] ?? '-01'}` : null
  const match = day ? archives.find((archive) => archive[1] >= day) : undefined
  return (match ?? archives[archives.length - 1])[0]
}

// The Vault snapshot that holds every key of the dump `dumpKey` (a club deleted later has no key in later snapshots).
export function snapshotForDump(names, dumpKey) {
  return archiveForDump(names, dumpKey, VAULT_NAME)
}

// The files archive of the night of the dump `dumpKey`, so the restored records and files match.
export function filesArchiveForDump(names, dumpKey) {
  return archiveForDump(names, dumpKey, FILES_NAME)
}

// Tool output may echo the connection target and, in `DETAIL`/`CONTEXT` lines, values of a row; keep only the
// headline of each message, with any URL or password redacted.
export function sanitizeStderr(text) {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !/^(DETAIL|CONTEXT|HINT|LINE \d+):/.test(line))
    .map((line) =>
      line.replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, '[redacted-url]').replace(/password=\S+/gi, 'password=[redacted]'),
    )
    .join(' | ')
    .slice(0, 500)
}

// Runs `steps` as a shell-free pipeline (each step's stdout feeds the next step's stdin) and resolves when every
// process has ended. The last step's stdout is returned when `capture` is set. A missing binary counts as exit 127.
export function runPipeline(steps, { spawnImpl = spawn, capture = false } = {}) {
  return new Promise((resolve) => {
    const results = steps.map((step) => ({ command: step.command, code: null, stderr: '' }))
    let pending = steps.length
    let stdout = ''
    const settle = (index, code) => {
      if (results[index].code !== null) return
      results[index].code = code
      pending -= 1
      if (pending === 0) resolve({ results, stdout, ok: results.every((result) => result.code === 0) })
    }
    let previous = null
    steps.forEach((step, index) => {
      const last = index === steps.length - 1
      const child = spawnImpl(step.command, step.args, {
        env: step.env,
        stdio: [index === 0 ? 'ignore' : 'pipe', last && !capture ? 'ignore' : 'pipe', 'pipe'],
      })
      child.on('error', () => {
        results[index].stderr += `${step.command}: command not found or not executable`
        settle(index, 127)
      })
      child.on('close', (code) => settle(index, code ?? 1))
      child.stderr?.on('data', (chunk) => {
        results[index].stderr = (results[index].stderr + String(chunk)).slice(-STDERR_LIMIT)
      })
      if (previous) {
        child.stdin.on('error', () => {})
        previous.stdout.pipe(child.stdin)
      }
      if (last && capture) {
        child.stdout.on('data', (chunk) => {
          stdout += String(chunk)
        })
      }
      previous = child
    })
  })
}

// Streams `body` (a web ReadableStream, such as a fetch response body) into the stdin of one process, so the bytes
// never touch the disk before the process has handled them. Resolves `{ code, stderr, interrupted }`: `interrupted`
// when the body broke off mid-stream (the process is then stopped and counts as failed). A missing binary is 127.
export function streamInto(body, step, { spawnImpl = spawn } = {}) {
  return new Promise((resolve) => {
    let stderr = ''
    let interrupted = false
    let settled = false
    const settle = (code) => {
      if (settled) return
      settled = true
      resolve({ code: interrupted ? 1 : code, stderr, interrupted })
    }
    const child = spawnImpl(step.command, step.args, { env: step.env, stdio: ['pipe', 'ignore', 'pipe'] })
    child.on('error', () => {
      stderr += `${step.command}: command not found or not executable`
      settle(127)
    })
    child.on('close', (code) => settle(code ?? 1))
    child.stderr.on('data', (chunk) => {
      stderr = (stderr + String(chunk)).slice(-STDERR_LIMIT)
    })
    child.stdin.on('error', () => {})
    const source = Readable.fromWeb(body)
    source.on('error', () => {
      interrupted = true
      child.kill()
    })
    source.pipe(child.stdin)
  })
}

// Every step that failed, as `{ step, exitCode, detail }`, with the detail sanitized.
export function failures(run) {
  return run.results
    .filter((result) => result.code !== 0)
    .map((result) => ({ step: result.command, exitCode: result.code, detail: sanitizeStderr(result.stderr) }))
}

// Names of the files in a remote folder, read from `rclone lsjson` output.
export function parseListing(stdout) {
  return JSON.parse(stdout || '[]')
    .filter((entry) => !entry.IsDir)
    .map((entry) => entry.Name)
}
