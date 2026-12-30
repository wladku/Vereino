// Unit tests for the Dockerfile guard `scripts/check-dockerfiles.mjs` (engineering standards S14.8; issue #463).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  BUILD_ROOTS,
  checkBuildRoots,
  checkDockerfile,
  checkRepository,
  contextSources,
  copyTarget,
  DOCKERFILES,
  fixCovers,
  isRootUser,
  parseFrom,
  parseInstructions,
  permissionFixes,
  resolveImagePath,
  ROOT_FINAL_STAGES,
  runCli,
  runMountTypes,
  secretArgNames,
  writeBuildRootMirrors,
} from '../../../../scripts/check-dockerfiles.mjs'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..')
const DIGEST = `sha256:${'a'.repeat(64)}`
const PINNED = `node:24-alpine@${DIGEST}`

function tempRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-dockerfiles-'))
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
    fs.writeFileSync(path.join(dir, name), content)
  }
  return dir
}

const GOOD = `FROM ${PINNED} AS builder\nRUN build\n\nFROM ${PINNED} AS runner\nCOPY --from=builder --chmod=0644 /a /a\nUSER node\nCMD ["x"]\n`

test('the repository Dockerfiles pass (pinned bases, non-root final stages)', () => {
  assert.deepEqual(checkRepository(REPO_ROOT), [])
  // The backup and key store build roots are self-contained and the mirrors match their sources (#1328).
  assert.deepEqual(checkBuildRoots(REPO_ROOT), [])
})

test('parseInstructions joins continuations and drops comments and blank lines', () => {
  const source = '# header\r\n\r\nFROM a AS b\nRUN one \\\n  # inside\n  two\nrun lower\n\\\n\nUSER x'
  assert.deepEqual(parseInstructions(source), [
    { line: 3, instruction: 'FROM', args: 'a AS b' },
    { line: 4, instruction: 'RUN', args: 'one  two' },
    { line: 7, instruction: 'RUN', args: 'lower' },
    { line: 10, instruction: 'USER', args: 'x' },
  ])
})

test('parseFrom reads the image and the stage name, skipping flags', () => {
  assert.deepEqual(parseFrom(`--platform=linux/amd64 ${PINNED} as Runner`), { image: PINNED, stage: 'runner' })
  assert.deepEqual(parseFrom('node:24'), { image: 'node:24', stage: null })
  assert.deepEqual(parseFrom('node:24 AS'), { image: 'node:24', stage: '' })
  assert.deepEqual(parseFrom(''), { image: '', stage: null })
  assert.deepEqual(parseFrom('--platform=linux/amd64'), { image: '', stage: null })
})

test('isRootUser recognises root by name or uid, with or without a group', () => {
  for (const user of ['root', '0', 'root:root', '0:0', ' ', ':node']) assert.equal(isRootUser(user), true, user)
  for (const user of ['node', 'omuser', '1001', '1001:1001']) assert.equal(isRootUser(user), false, user)
})

test('a pinned multi-stage Dockerfile with a non-root final stage passes', () => {
  assert.deepEqual(checkDockerfile('Dockerfile', GOOD), [])
  assert.deepEqual(checkDockerfile('Dockerfile', `FROM ${PINNED} AS base\nFROM BASE\nUSER 1001\n`), [])
  assert.deepEqual(checkDockerfile('Dockerfile', 'FROM scratch\nUSER 65534\n'), [])
})

test('a base image by tag only, or through a build argument, fails', () => {
  assert.deepEqual(checkDockerfile('Dockerfile', 'FROM node:24-alpine AS builder\nUSER node\n'), [
    'Dockerfile:1: base image "node:24-alpine" is not pinned by digest (use <image>:<tag>@sha256:<digest>)',
  ])
  assert.equal(checkDockerfile('Dockerfile', 'ARG BASE\nFROM ${BASE}\nUSER node\n').length, 1)
  assert.equal(checkDockerfile('Dockerfile', `FROM node@sha256:short\nUSER node\n`).length, 1)
})

test('a final stage switched to root fails (negative case of the acceptance criteria)', () => {
  assert.deepEqual(checkDockerfile('Dockerfile', GOOD.replace('USER node', 'USER root')), [
    'Dockerfile: the final stage runs as root (USER root)',
  ])
  assert.deepEqual(checkDockerfile('Dockerfile', `${GOOD}USER 0\n`), [
    'Dockerfile: the final stage runs as root (USER 0)',
  ])
})

test('a final stage without USER fails even when an earlier stage set one', () => {
  assert.deepEqual(checkDockerfile('Dockerfile', `FROM ${PINNED} AS a\nUSER node\nFROM ${PINNED} AS b\nCMD ["x"]\n`), [
    'Dockerfile:3: the final stage sets no USER, so the image runs as root',
  ])
})

test('secretArgNames picks the names that look like secrets', () => {
  assert.deepEqual(secretArgNames('ENTERPRISE_TOKEN='), ['ENTERPRISE_TOKEN'])
  assert.deepEqual(secretArgNames('A=1 db_password B api_key=x PRIVATEKEY GH_SECRET=y'), [
    'db_password',
    'api_key',
    'PRIVATEKEY',
    'GH_SECRET',
  ])
  assert.deepEqual(secretArgNames('ENTERPRISE_REF= ENTERPRISE_REPO=wladku/vereino-enterprise'), [])
})

test('a secret passed as a build argument fails (#1056)', () => {
  assert.deepEqual(checkDockerfile('Dockerfile', `FROM ${PINNED} AS clone\nARG ENTERPRISE_TOKEN=\nRUN x\n${GOOD}`), [
    'Dockerfile:2: build argument "ENTERPRISE_TOKEN" looks like a secret; keep secrets out of the build and pass fetched sources with --build-context instead',
  ])
  assert.deepEqual(checkDockerfile('Dockerfile', `FROM ${PINNED} AS clone\nARG ENTERPRISE_REF=\nRUN x\n${GOOD}`), [])
})

test('runMountTypes reads the type of each --mount flag before the command', () => {
  assert.deepEqual(runMountTypes('--mount=type=secret,id=enterprise_token mkdir -p /x'), ['secret'])
  assert.deepEqual(runMountTypes('--mount=type=cache,target=/root/.yarn --network=none yarn install'), ['cache'])
  assert.deepEqual(runMountTypes('--mount=target=/src yarn build'), ['bind'])
  assert.deepEqual(runMountTypes('echo --mount=type=secret'), [])
})

test('a RUN mount other than type=cache fails, because Railway rejects it', () => {
  assert.deepEqual(
    checkDockerfile('Dockerfile', `FROM ${PINNED} AS clone\nRUN --mount=type=secret,id=enterprise_token x\n${GOOD}`),
    ['Dockerfile:2: RUN --mount=type=secret is not supported by Railway; only type=cache is allowed'],
  )
  assert.deepEqual(
    checkDockerfile('Dockerfile', `FROM ${PINNED} AS build\nRUN --mount=type=cache,target=/root/.cache x\n${GOOD}`),
    [],
  )
})

test('copyTarget reads the destination and whether a flag sets the mode or owner (#1184)', () => {
  assert.deepEqual(copyTarget('a b ./dest/'), { hasMode: false, destination: './dest/' })
  assert.deepEqual(copyTarget('--from=builder --chmod=0644 /a /a'), { hasMode: true, destination: '/a' })
  assert.deepEqual(copyTarget('--chown=node:node x /x'), { hasMode: true, destination: '/x' })
  assert.deepEqual(copyTarget('--link ["a b", "/c d"]'), { hasMode: false, destination: '/c d' })
  assert.deepEqual(copyTarget('--from=builder'), { hasMode: false, destination: '' })
})

test('resolveImagePath resolves against the working directory and drops quotes and trailing slashes', () => {
  assert.equal(resolveImagePath('/app', './scripts/'), '/app/scripts')
  assert.equal(resolveImagePath('/app', '"/srv/x"'), '/srv/x')
  assert.equal(resolveImagePath('/', "'a/../b'"), '/b')
})

test('permissionFixes lists the paths of each chmod and chown, skipping variables', () => {
  assert.deepEqual(permissionFixes('adduser -D omuser && chown -R omuser:omuser /app', '/'), [
    { path: '/app', recursive: true },
  ])
  assert.deepEqual(
    permissionFixes('chmod 0644 a.hcl b ; chmod --recursive a+rX "$HOME" /p | sudo chmod -vR 1 c', '/w'),
    [
      { path: '/w/a.hcl', recursive: false },
      { path: '/w/b', recursive: false },
      { path: '/p', recursive: true },
      { path: '/w/c', recursive: true },
    ],
  )
  assert.deepEqual(permissionFixes('yarn install || echo chmodded', '/'), [])
})

test('fixCovers matches the destination itself, or a directory above it when recursive', () => {
  assert.equal(fixCovers('/app/x', { path: '/app/x', recursive: false }), true)
  assert.equal(fixCovers('/app/x', { path: '/app', recursive: false }), false)
  assert.equal(fixCovers('/app/x', { path: '/app', recursive: true }), true)
  assert.equal(fixCovers('/application', { path: '/app', recursive: true }), false)
  assert.equal(fixCovers('/app', { path: '/', recursive: true }), true)
})

test('a COPY without a mode into a non-root stage fails unless a root RUN chmod or chown covers it (#1184)', () => {
  const stage = (body) => checkDockerfile('Dockerfile', `FROM ${PINNED}\nWORKDIR /backup\n${body}`)
  assert.deepEqual(stage('COPY a.mjs ./scripts/\nADD b /b\nUSER node\n'), [
    'Dockerfile:3: COPY to "/backup/scripts" keeps the checkout\'s file mode, but the stage runs as USER node; add --chmod=/--chown= or a RUN chmod -R a+rX on it before USER',
    'Dockerfile:4: ADD to "/b" keeps the checkout\'s file mode, but the stage runs as USER node; add --chmod=/--chown= or a RUN chmod -R a+rX on it before USER',
  ])
  assert.deepEqual(stage('COPY a.mjs ./scripts/\nRUN chmod -R a+rX /backup\nUSER node\n'), [])
  assert.deepEqual(stage('COPY --chown=node:node a ./a\nCOPY --chmod=0755 b ./b\nUSER node\n'), [])
  // A RUN as the non-root user cannot change root's files; switching back to root can.
  assert.equal(stage('USER node\nCOPY a ./a\nRUN chmod -R a+rX /backup\n').length, 1)
  assert.deepEqual(stage('USER node\nCOPY a ./a\nUSER root\nRUN chmod -R a+rX /backup\nUSER node\n'), [])
  // A chmod before the COPY does not cover it.
  assert.equal(stage('RUN chmod -R a+rX /backup\nCOPY a ./a\nUSER node\n').length, 1)
  // Earlier stages that run as root may copy without a mode.
  assert.deepEqual(checkDockerfile('Dockerfile', `FROM ${PINNED} AS build\nCOPY . .\n${GOOD}`), [])
  // An earlier non-root stage is checked too.
  assert.equal(
    checkDockerfile('Dockerfile', `FROM ${PINNED} AS tool\nCOPY a /a\nUSER node\n${GOOD}`)[0],
    'Dockerfile:2: COPY to "/a" keeps the checkout\'s file mode, but the stage runs as USER node; add --chmod=/--chown= or a RUN chmod -R a+rX on it before USER',
  )
})

test('the key store Dockerfile is checked; its root final stage is allowed only there (#1264)', () => {
  const VAULT = 'docker/vault/Dockerfile'
  assert.ok(DOCKERFILES.includes(VAULT))
  assert.deepEqual(ROOT_FINAL_STAGES, { [VAULT]: 'vault' })
  const vault = `FROM hashicorp/vault:1.21@${DIGEST}\nCOPY --chmod=0644 vault.hcl /vault/config/vault.hcl\nENTRYPOINT ["x"]\n`
  assert.deepEqual(checkDockerfile(VAULT, vault), [])
  // The same file anywhere else still needs a non-root USER.
  assert.deepEqual(checkDockerfile('docker/backup/Dockerfile', vault), [
    'docker/backup/Dockerfile:1: the final stage sets no USER, so the image runs as root',
  ])
  // Vault 2 images run as `vault`, so the file asks for root itself; only this file may.
  assert.deepEqual(checkDockerfile(VAULT, `${vault}USER root\n`), [])
  assert.deepEqual(checkDockerfile('docker/backup/Dockerfile', `${vault}USER root\n`), [
    'docker/backup/Dockerfile: the final stage runs as root (USER root)',
  ])
  // Copies are still checked for `vault` then.
  assert.equal(checkDockerfile(VAULT, `${vault.replace('--chmod=0644 ', '')}USER root\n`).length, 1)
  // The other rules apply to the key store image: digest pin, secret ARG, mount type.
  assert.deepEqual(checkDockerfile(VAULT, vault.replace(`@${DIGEST}`, '')), [
    `${VAULT}:1: base image "hashicorp/vault:1.21" is not pinned by digest (use <image>:<tag>@sha256:<digest>)`,
  ])
  assert.deepEqual(checkDockerfile(VAULT, `${vault}ARG VAULT_TOKEN\n`), [
    `${VAULT}:4: build argument "VAULT_TOKEN" looks like a secret; keep secrets out of the build and pass fetched sources with --build-context instead`,
  ])
  assert.deepEqual(checkDockerfile(VAULT, `${vault}RUN --mount=type=secret,id=t x\n`), [
    `${VAULT}:4: RUN --mount=type=secret is not supported by Railway; only type=cache is allowed`,
  ])
  // Copies are checked for the user the entrypoint drops to (#1110).
  assert.deepEqual(checkDockerfile(VAULT, vault.replace('--chmod=0644 ', '')), [
    `${VAULT}:2: COPY to "/vault/config/vault.hcl" keeps the checkout's file mode, but the stage runs as USER vault; add --chmod=/--chown= or a RUN chmod -R a+rX on it before USER`,
  ])
  // A file without FROM is still reported as such.
  assert.deepEqual(checkDockerfile(VAULT, '# nothing\n'), [`${VAULT}: no FROM instruction`])
})

test('a file without FROM fails', () => {
  assert.deepEqual(checkDockerfile('Dockerfile', '# nothing\n'), ['Dockerfile: no FROM instruction'])
})

test('checkRepository reports a missing file and checks the listed ones', () => {
  const dir = tempRepo({ Dockerfile: GOOD.replace('USER node', 'USER root') })
  assert.deepEqual(checkRepository(dir, ['Dockerfile', 'docker/missing/Dockerfile']), [
    'Dockerfile: the final stage runs as root (USER root)',
    'docker/missing/Dockerfile: file not found',
  ])
  assert.deepEqual(DOCKERFILES, ['Dockerfile', 'docker/backup/Dockerfile', 'docker/vault/Dockerfile'])
})

/** A repository whose backup build root copies one mirrored script and one file of its own. */
function backupRepo(mirrorContent = 'x\n') {
  const backup = `FROM ${PINNED}\nCOPY scripts/a.mjs ./scripts/\nCOPY age.txt ./docker/backup/age.txt\nRUN chmod -R a+rX /backup\nUSER node\n`
  const files = {
    Dockerfile: GOOD,
    'docker/backup/Dockerfile': backup,
    'docker/vault/Dockerfile': GOOD,
    'docker/backup/age.txt': 'age1\n',
    'scripts/a.mjs': 'x\n',
  }
  if (mirrorContent !== null) files['docker/backup/scripts/a.mjs'] = mirrorContent
  return tempRepo(files)
}

const ROOTS = { 'docker/backup/Dockerfile': { dir: 'docker/backup', mirrors: ['scripts/a.mjs'] } }

test('the backup image builds from its own directory with the scripts it needs mirrored (#1328)', () => {
  assert.deepEqual(Object.keys(BUILD_ROOTS), ['docker/backup/Dockerfile', 'docker/vault/Dockerfile'])
  assert.deepEqual(BUILD_ROOTS['docker/vault/Dockerfile'], { dir: 'docker/vault', mirrors: [] })
  assert.equal(BUILD_ROOTS['docker/backup/Dockerfile'].dir, 'docker/backup')
  assert.deepEqual(BUILD_ROOTS['docker/backup/Dockerfile'].mirrors, [
    'scripts/backup-common.mjs',
    'scripts/backup-dump.mjs',
    'scripts/backup-restore.mjs',
    'scripts/vps-host-check.mjs',
    'packages/app/scripts/vereino-ops-signal.mjs',
  ])
})

test('contextSources lists what a COPY or ADD reads from the build context', () => {
  assert.deepEqual(contextSources('a b ./c/'), ['a', 'b'])
  assert.deepEqual(contextSources('--chmod=0644 "dir/" /x'), ['dir'])
  assert.deepEqual(contextSources('["a b", "c"]'), ['a b'])
  assert.deepEqual(contextSources('--from=builder /a /a'), [])
  assert.deepEqual(contextSources('--chown=node'), [])
  assert.deepEqual(contextSources('https://example.test/x.tgz local.txt /x'), ['local.txt'])
})

test('checkBuildRoots passes a self-contained build root with current mirrors', () => {
  assert.deepEqual(checkBuildRoots(backupRepo(), ROOTS), [])
})

test('checkBuildRoots reports a stale or missing mirror and a missing source', () => {
  assert.deepEqual(checkBuildRoots(backupRepo('old\n'), ROOTS), [
    'docker/backup/scripts/a.mjs: differs from scripts/a.mjs; run node scripts/check-dockerfiles.mjs --write',
  ])
  assert.deepEqual(checkBuildRoots(backupRepo(null), ROOTS), [
    'docker/backup/Dockerfile:2: COPY source "scripts/a.mjs" is not inside the build root docker/backup/ (Railway uploads only that directory)',
    'docker/backup/scripts/a.mjs: differs from scripts/a.mjs; run node scripts/check-dockerfiles.mjs --write',
  ])
  const dir = backupRepo()
  fs.rmSync(path.join(dir, 'scripts/a.mjs'))
  assert.deepEqual(checkBuildRoots(dir, ROOTS), ['scripts/a.mjs: file not found (mirrored into docker/backup/)'])
})

test('checkBuildRoots reports a COPY source outside the build root and a missing Dockerfile', () => {
  const dir = backupRepo()
  const dockerfile = path.join(dir, 'docker/backup/Dockerfile')
  fs.writeFileSync(
    dockerfile,
    `FROM ${PINNED}\nADD ../../scripts/a.mjs /x\nCOPY .. /y\nCOPY --from=b /z /z\nUSER node\n`,
  )
  assert.deepEqual(checkBuildRoots(dir, ROOTS), [
    'docker/backup/Dockerfile:2: ADD source "../../scripts/a.mjs" is not inside the build root docker/backup/ (Railway uploads only that directory)',
    'docker/backup/Dockerfile:3: COPY source ".." is not inside the build root docker/backup/ (Railway uploads only that directory)',
  ])
  fs.rmSync(dockerfile)
  assert.deepEqual(checkBuildRoots(dir, ROOTS), ['docker/backup/Dockerfile: file not found'])
})

test('writeBuildRootMirrors rewrites only stale or missing copies and skips a missing source', () => {
  const dir = backupRepo(null)
  assert.deepEqual(writeBuildRootMirrors(dir, ROOTS), ['docker/backup/scripts/a.mjs'])
  assert.equal(fs.readFileSync(path.join(dir, 'docker/backup/scripts/a.mjs'), 'utf8'), 'x\n')
  assert.deepEqual(writeBuildRootMirrors(dir, ROOTS), [])
  fs.writeFileSync(path.join(dir, 'scripts/a.mjs'), 'y\n')
  assert.deepEqual(writeBuildRootMirrors(dir, ROOTS), ['docker/backup/scripts/a.mjs'])
  fs.rmSync(path.join(dir, 'scripts/a.mjs'))
  assert.deepEqual(writeBuildRootMirrors(dir, ROOTS), [])
  // Without an argument it reads the repository's build roots; the checkout is current, so nothing changes.
  assert.deepEqual(writeBuildRootMirrors(REPO_ROOT), [])
})

/** A temporary repository holding the real backup build root and its mirrors, copied from this checkout. */
function realBackupRepo() {
  const { dir, mirrors } = BUILD_ROOTS['docker/backup/Dockerfile']
  const files = { Dockerfile: GOOD, 'docker/vault/Dockerfile': GOOD }
  for (const file of [
    'docker/backup/Dockerfile',
    'docker/backup/age-recipients.txt',
    ...mirrors,
    ...mirrors.map((m) => `${dir}/${m}`),
  ]) {
    files[file] = fs.readFileSync(path.join(REPO_ROOT, file))
  }
  return tempRepo(files)
}

test('runCli exits 0 for a clean repository given by --root', () => {
  const dir = realBackupRepo()
  const lines = []
  assert.equal(runCli({ argv: ['--root', dir], log: (line) => lines.push(line), error: () => {} }), 0)
  assert.match(
    lines[0],
    /3 Dockerfile\(s\) pinned by digest, final stages non-root, no secret build arguments, only cache mounts, copied files moded for the non-root user; 2 build root\(s\) self-contained with current mirrors/,
  )
})

test('runCli --write refreshes a stale mirror before checking (#1328)', () => {
  const dir = realBackupRepo()
  const stale = 'docker/backup/scripts/backup-dump.mjs'
  fs.writeFileSync(path.join(dir, stale), '// stale\n')
  const errors = []
  assert.equal(runCli({ argv: ['--root', dir], log: () => {}, error: (line) => errors.push(line) }), 1)
  assert.deepEqual(errors, [
    `${stale}: differs from scripts/backup-dump.mjs; run node scripts/check-dockerfiles.mjs --write`,
    'dockerfiles:check: 1 problem(s)',
  ])
  const lines = []
  assert.equal(runCli({ argv: ['--root', dir, '--write'], log: (line) => lines.push(line), error: () => {} }), 0)
  assert.equal(lines[0], `dockerfiles:check: wrote ${stale}`)
  assert.equal(lines.length, 2)
})

test('runCli exits 1 listing every problem, reading the working directory without --root', () => {
  const dir = tempRepo({ Dockerfile: GOOD.replace('USER node', 'USER root') })
  const errors = []
  assert.equal(runCli({ argv: ['--root'], cwd: dir, log: () => {}, error: (line) => errors.push(line) }), 1)
  assert.deepEqual(errors, [
    'Dockerfile: the final stage runs as root (USER root)',
    'docker/backup/Dockerfile: file not found',
    'docker/vault/Dockerfile: file not found',
    'docker/backup/Dockerfile: file not found',
    'docker/vault/Dockerfile: file not found',
    'dockerfiles:check: 5 problem(s)',
  ])
})

test('runCli defaults to the process arguments, working directory and console', (t) => {
  const logged = t.mock.method(console, 'log', () => {})
  const errored = t.mock.method(console, 'error', () => {})
  const savedArgv = process.argv
  t.after(() => {
    process.argv = savedArgv
  })
  process.argv = ['node', 'check-dockerfiles.mjs', '--root', REPO_ROOT]
  assert.equal(runCli(), 0)
  assert.equal(logged.mock.callCount(), 1)
  const dir = tempRepo({})
  process.argv = ['node', 'check-dockerfiles.mjs', '--root', dir]
  assert.equal(runCli(), 1)
  assert.ok(errored.mock.callCount() > 0)
})
