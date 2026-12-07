// Unit tests of the uploaded-files archive in the nightly backup job and its restore (VPS spec DD-H15, Q-H06, J-H04;
// issue #956). The binaries (tar, age, rclone, pg_restore, psql) are replaced by a scripted `run`; the end-to-end
// drill with the real binaries and a byte-for-byte comparison is `backup-drill.e2e.mjs` (`yarn test:backup`).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { backupNames, expiredBackups, filesArchiveForDump } from '../../../../scripts/backup-common.mjs'
import { countFiles, FILES_DIR_VARIABLE, main as dumpMain } from '../../../../scripts/backup-dump.mjs'
import { filesTargetProblem, main as restoreMain, parseArgs } from '../../../../scripts/backup-restore.mjs'

const KEY = 'age1qyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqs3290gq'
const BUCKET_ENV = {
  BACKUP_S3_BUCKET: 'vereino-backups',
  BACKUP_S3_ENDPOINT: 'https://s3.example.eu',
  BACKUP_S3_ACCESS_KEY_ID: 'access',
  BACKUP_S3_SECRET_ACCESS_KEY: 'secret-value',
  BACKUP_S3_PREFIX: 'staging',
}

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backup-files-test-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

// A scripted `run`: `respond(steps)` returns `{ code, stdout, stderr }` for every step of the pipeline (or an array,
// one per step). A successful `age --output` step writes its output file, so the scripts can stat it.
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
    for (const step of steps) {
      const output = step.args.indexOf('--output')
      if (step.command === 'age' && output >= 0 && results.every((result) => result.code === 0))
        fs.writeFileSync(step.args[output + 1], 'bytes')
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
const now = () => new Date('2026-11-20T02:30:00Z')
const filesArchives = (count) =>
  Array.from({ length: count }, (_, index) => `vereino-files-2026-10-${String(index + 1).padStart(2, '0')}.tar.age`)

// An attachments directory with two files, one of them in a subdirectory.
function attachments(dir) {
  const root = path.join(dir, 'attachments')
  fs.mkdirSync(path.join(root, 'tenant', 'org'), { recursive: true })
  fs.writeFileSync(path.join(root, 'tenant', 'org', 'photo.jpg'), Buffer.from([0, 255, 1, 254]))
  fs.writeFileSync(path.join(root, 'consent.pdf'), '%PDF-1.7')
  return root
}

function dumpEnv(dir, extra = {}) {
  const recipients = path.join(dir, 'recipients.txt')
  fs.writeFileSync(recipients, `${KEY}\n`)
  return { ...BUCKET_ENV, DATABASE_URL: 'postgres://u:p@h/db', BACKUP_AGE_RECIPIENTS_FILE: recipients, ...extra }
}

async function runDump(t, { env, respond }) {
  const dir = tempDir(t)
  const out = collector()
  const err = collector()
  const { run, calls } = scriptedRun(respond)
  const code = await dumpMain({
    env: env(dir),
    now,
    stdout: out.write,
    stderr: err.write,
    run,
    tmpDir: dir,
    fetchImpl: async () => assert.fail('no heartbeat is configured'),
  })
  return { code, out: out.lines, err: err.lines, calls, dir }
}

const commands = (calls) => calls.map((call) => call.steps.map((step) => step.command).join('|'))

// --- shared helpers -------------------------------------------------------------------------------------------

test('backupNames names one files archive per UTC day and expiredBackups keeps the newest 30', () => {
  assert.equal(backupNames(new Date('2026-11-20T23:59:00Z')).files, 'vereino-files-2026-11-20.tar.age')
  const names = [...filesArchives(31), 'vereino-2026-10-01.dump.age', 'notes.txt']
  assert.deepEqual(expiredBackups(names, { kind: 'files', keep: 30 }), ['vereino-files-2026-10-01.tar.age'])
})

test('filesArchiveForDump picks the archive of the dump night, else the newest, else null', () => {
  const names = ['vereino-files-2026-11-19.tar.age', 'vereino-files-2026-11-18.tar.age', 'x.txt']
  assert.equal(filesArchiveForDump(names, 'daily/vereino-2026-11-18.dump.age'), 'vereino-files-2026-11-18.tar.age')
  assert.equal(filesArchiveForDump(names, 'monthly/vereino-2026-12.dump.age'), 'vereino-files-2026-11-19.tar.age')
  assert.equal(filesArchiveForDump(names, 'manual.dump'), 'vereino-files-2026-11-19.tar.age')
  assert.equal(filesArchiveForDump(['x.txt'], 'daily/vereino-2026-11-18.dump.age'), null)
})

test('countFiles counts regular files below a directory and is null for a missing path or a file', (t) => {
  const root = attachments(tempDir(t))
  assert.equal(countFiles(root), 2)
  assert.equal(countFiles(path.join(root, 'consent.pdf')), null)
  assert.equal(countFiles(path.join(root, 'missing')), null)
})

// --- dump -----------------------------------------------------------------------------------------------------

test('without BACKUP_FILES_DIR the files archive is skipped', async (t) => {
  const result = await runDump(t, { env: (dir) => dumpEnv(dir) })
  assert.equal(result.code, 0)
  assert.ok(result.out.some((line) => line.msg === 'backup.files.skipped' && line.variable === FILES_DIR_VARIABLE))
  assert.ok(!commands(result.calls).some((command) => command.startsWith('tar')))
})

test('the files directory is archived with tar into age, uploaded and pruned to 30 copies', async (t) => {
  let root
  const result = await runDump(t, {
    env: (dir) => {
      root = attachments(dir)
      return dumpEnv(dir, { [FILES_DIR_VARIABLE]: ` ${root} ` })
    },
    respond: (steps) =>
      steps[0].command === 'rclone' && steps[0].args[0] === 'lsjson' && steps[0].args[2].endsWith('/files')
        ? { stdout: listing(filesArchives(31)) }
        : {},
  })
  assert.equal(result.code, 0, JSON.stringify(result.err))
  const archive = result.calls.find((call) => call.steps[0].command === 'tar')
  assert.deepEqual(archive.steps[0].args, ['-C', root, '-cf', '-', '.'])
  assert.equal(archive.steps[1].command, 'age')
  assert.ok(archive.steps[1].args.includes('--encrypt'))
  const uploads = result.calls.filter((call) => call.steps[0].args[0] === 'copyto').map((call) => call.steps[0].args[2])
  assert.ok(uploads.includes(':s3:vereino-backups/staging/files/vereino-files-2026-11-20.tar.age'))
  const deleted = result.calls
    .filter((call) => call.steps[0].args[0] === 'deletefile')
    .map((call) => call.steps[0].args[1])
  assert.ok(deleted.includes(':s3:vereino-backups/staging/files/vereino-files-2026-10-01.tar.age'))
  const succeeded = result.out.find((line) => line.msg === 'backup.files.succeeded')
  assert.deepEqual(succeeded, {
    level: 'info',
    job: 'backup:dump',
    msg: 'backup.files.succeeded',
    key: 'staging/files/vereino-files-2026-11-20.tar.age',
    files: 2,
    bytes: 5,
    pruned: 1,
  })
  assert.ok(result.out.some((line) => line.signal === 'vereino.ops.backup.succeeded'))
  assert.equal(fs.readdirSync(result.dir).filter((name) => name.startsWith('vereino-backup-')).length, 0)
})

test('a missing files directory is backup.files.failed and fails the run after the dump is uploaded', async (t) => {
  const result = await runDump(t, {
    env: (dir) => dumpEnv(dir, { [FILES_DIR_VARIABLE]: path.join(dir, 'no-volume') }),
  })
  assert.equal(result.code, 1)
  const failed = result.err.find((line) => line.msg === 'backup.files.failed')
  assert.equal(failed.reason, 'files-missing')
  assert.equal(failed.variable, FILES_DIR_VARIABLE)
  assert.ok(!JSON.stringify(failed).includes('no-volume'), 'the path is not logged')
  const signal = result.err.find((line) => line.signal === 'vereino.ops.backup.failed')
  assert.equal(signal.step, 'files-archive')
  assert.equal(signal.reason, 'files-missing')
  assert.ok(result.out.some((line) => line.msg === 'backup.dump.succeeded'))
})

test('a failing tar is files-archive-failed and uploads nothing for the files', async (t) => {
  const result = await runDump(t, {
    env: (dir) => dumpEnv(dir, { [FILES_DIR_VARIABLE]: attachments(dir) }),
    respond: (steps) =>
      steps[0].command === 'tar' ? [{ code: 1, stderr: 'tar: ./x: Permission denied' }, { code: 0 }] : {},
  })
  assert.equal(result.code, 1)
  const failed = result.err.find((line) => line.msg === 'backup.files.failed')
  assert.equal(failed.reason, 'files-archive-failed')
  assert.deepEqual(failed.failed, [{ step: 'tar', exitCode: 1, detail: 'tar: ./x: Permission denied' }])
  const uploads = result.calls.filter((call) => call.steps[0].args[0] === 'copyto').map((call) => call.steps[0].args[2])
  assert.ok(!uploads.some((key) => key.includes('/files/')))
})

test('after a failed dump the files are still archived and the dump failure stays the reported step', async (t) => {
  const result = await runDump(t, {
    env: (dir) => dumpEnv(dir, { [FILES_DIR_VARIABLE]: attachments(dir) }),
    respond: (steps) => (steps[0].command === 'pg_dump' ? [{ code: 1, stderr: 'connection refused' }, {}] : {}),
  })
  assert.equal(result.code, 1)
  assert.ok(result.out.some((line) => line.msg === 'backup.files.succeeded'))
  assert.equal(result.err.find((line) => line.signal === 'vereino.ops.backup.failed').step, 'dump-failed')
})

test('when both the dump and the files fail, the dump failure stays the reported step', async (t) => {
  const result = await runDump(t, {
    env: (dir) => dumpEnv(dir, { [FILES_DIR_VARIABLE]: path.join(dir, 'missing') }),
    respond: (steps) => (steps[0].command === 'pg_dump' ? [{ code: 1 }, {}] : {}),
  })
  assert.equal(result.code, 1)
  assert.ok(result.err.some((line) => line.msg === 'backup.files.failed'))
  assert.equal(result.err.find((line) => line.signal === 'vereino.ops.backup.failed').step, 'dump-failed')
})

// --- restore --------------------------------------------------------------------------------------------------

test('parseArgs accepts --files-target and --files-object and refuses them out of context', () => {
  const options = parseArgs(['--identity', 'k', '--target', 'db', '--files-target', '/r', '--files-object', 'files/a'])
  assert.equal(options.filesTarget, '/r')
  assert.equal(options.filesObject, 'files/a')
  assert.deepEqual(parseArgs(['--counts-only', '--target', 'db', '--files-target', '/r']), {
    error: '--files-target cannot be used with --counts-only',
  })
  assert.deepEqual(parseArgs(['--identity', 'k', '--target', 'db', '--files-object', 'files/a']), {
    error: '--files-object needs --files-target',
  })
})

test('filesTargetProblem allows a missing path or an empty directory only', (t) => {
  const dir = tempDir(t)
  assert.equal(filesTargetProblem(path.join(dir, 'new')), null)
  fs.mkdirSync(path.join(dir, 'empty'))
  assert.equal(filesTargetProblem(path.join(dir, 'empty')), null)
  fs.writeFileSync(path.join(dir, 'file'), 'x')
  assert.equal(filesTargetProblem(path.join(dir, 'file')), 'target-not-a-directory')
  assert.equal(filesTargetProblem(dir), 'target-not-empty')
})

// Runs the restore with `--files-target`; `respond` scripts the tools, `unpack(target)` plays tar -x.
async function runRestore(t, { args = [], respond = () => ({}), unpack, target: givenTarget } = {}) {
  const dir = tempDir(t)
  const identity = path.join(dir, 'identity.txt')
  fs.writeFileSync(identity, 'AGE-SECRET-KEY-1TEST', { mode: 0o600 })
  fs.chmodSync(identity, 0o600)
  const target = givenTarget?.(dir) ?? path.join(dir, 'restored-files')
  const out = []
  const errors = []
  const { run, calls } = scriptedRun((steps) => {
    if (steps[0].command === 'tar' && unpack) unpack(steps[0].args[steps[0].args.indexOf('-C') + 1])
    if (steps[0].command === 'rclone' && steps[0].args[0] === 'lsjson') {
      const folder = steps[0].args[2]
      if (folder.endsWith('/daily')) return { stdout: listing(['vereino-2026-11-19.dump.age']) }
    }
    if (steps[0].command === 'psql') return { stdout: 'club.members\t3\n' }
    return respond(steps)
  })
  const code = await restoreMain({
    args: ['--identity', identity, '--target', 'postgres://u:p@h/scratch', '--files-target', target, ...args],
    env: { ...BUCKET_ENV, PATH: '/bin', HOME: '/home/node' },
    log: (line) => out.push(line),
    logError: (line) => errors.push(line),
    run,
    tmpDir: dir,
  })
  return { code, out, errors, calls, target }
}

const filesListing = (steps) =>
  steps[0].command === 'rclone' && steps[0].args[0] === 'lsjson' && steps[0].args[2].endsWith('/files')
    ? { stdout: listing(['vereino-files-2026-11-18.tar.age', 'vereino-files-2026-11-19.tar.age']) }
    : {}

test('a restore with --files-target unpacks the files archive of the dump night into a new directory', async (t) => {
  const result = await runRestore(t, {
    respond: filesListing,
    unpack: (target) => {
      fs.mkdirSync(path.join(target, 'tenant'), { recursive: true })
      fs.writeFileSync(path.join(target, 'tenant', 'a.jpg'), 'a')
      fs.writeFileSync(path.join(target, 'b.pdf'), 'b')
    },
  })
  assert.equal(result.code, 0, result.errors.join('\n'))
  const order = commands(result.calls)
  assert.ok(order.indexOf('pg_restore') > order.lastIndexOf('age'), 'decrypted before the database is touched')
  assert.ok(order.indexOf('tar') > order.indexOf('pg_restore'), 'unpacked after the database restore')
  const download = result.calls.find((call) => call.steps[0].args[1]?.includes('/files/'))
  assert.equal(download.steps[0].args[1], ':s3:vereino-backups/staging/files/vereino-files-2026-11-19.tar.age')
  const unpack = result.calls.find((call) => call.steps[0].command === 'tar').steps[0]
  assert.deepEqual(unpack.args.slice(0, 2), ['-x', '-f'])
  assert.ok(unpack.args.at(-1) === result.target)
  assert.ok(result.out.includes('Files archive staging/files/vereino-files-2026-11-19.tar.age decrypted'))
  assert.deepEqual(JSON.parse(result.out.at(-1)), {
    msg: 'backup.files.restored',
    object: 'staging/files/vereino-files-2026-11-19.tar.age',
    files: 2,
  })
})

test('--files-object restores the named archive into an existing empty directory', async (t) => {
  const result = await runRestore(t, {
    args: ['--files-object', 'files/vereino-files-2026-11-01.tar.age'],
    target: (dir) => {
      fs.mkdirSync(path.join(dir, 'volume'))
      return path.join(dir, 'volume')
    },
    unpack: () => {},
  })
  assert.equal(result.code, 0, result.errors.join('\n'))
  assert.ok(!result.calls.some((call) => call.steps[0].args[2]?.endsWith('/files')), 'no listing needed')
  assert.equal(JSON.parse(result.out.at(-1)).object, 'staging/files/vereino-files-2026-11-01.tar.age')
  assert.equal(JSON.parse(result.out.at(-1)).files, 0)
})

test('a non-empty files target is refused before anything is downloaded', async (t) => {
  const result = await runRestore(t, {
    target: (dir) => {
      fs.mkdirSync(path.join(dir, 'volume'))
      fs.writeFileSync(path.join(dir, 'volume', 'old.jpg'), 'x')
      return path.join(dir, 'volume')
    },
  })
  assert.equal(result.code, 1)
  assert.equal(result.calls.length, 0)
  const line = JSON.parse(result.errors[0])
  assert.equal(line.msg, 'backup.files.restore.failed')
  assert.equal(line.reason, 'target-not-empty')
})

test('without a files archive in the bucket the restore fails and touches no database', async (t) => {
  const result = await runRestore(t)
  assert.equal(result.code, 1)
  assert.ok(!commands(result.calls).includes('pg_restore'))
  const line = JSON.parse(result.errors[0])
  assert.deepEqual(line, {
    msg: 'backup.files.restore.failed',
    object: 'staging/files',
    reason: 'no-archive',
    note: 'no database, no Vault and no file was touched',
  })
})

test('a failing unpack is unpack-failed after the database restore', async (t) => {
  const result = await runRestore(t, {
    respond: (steps) => (steps[0].command === 'tar' ? { code: 2, stderr: 'tar: short read' } : filesListing(steps)),
  })
  assert.equal(result.code, 1)
  const line = JSON.parse(result.errors.at(-1))
  assert.equal(line.msg, 'backup.files.restore.failed')
  assert.equal(line.reason, 'unpack-failed')
  assert.match(line.detail, /tar exited 2: tar: short read/)
})
