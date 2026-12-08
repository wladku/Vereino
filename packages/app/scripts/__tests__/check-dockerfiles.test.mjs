// Unit tests for the Dockerfile guard `scripts/check-dockerfiles.mjs` (engineering standards S14.8; issue #463).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  checkDockerfile,
  checkRepository,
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

test('the key store Dockerfile is checked; its root final stage is allowed only there and only without USER (#1264)', () => {
  const VAULT = 'docker/vault/Dockerfile'
  assert.ok(DOCKERFILES.includes(VAULT))
  assert.deepEqual(ROOT_FINAL_STAGES, { [VAULT]: 'vault' })
  const vault = `FROM hashicorp/vault:1.21@${DIGEST}\nCOPY --chmod=0644 vault.hcl /vault/config/vault.hcl\nENTRYPOINT ["x"]\n`
  assert.deepEqual(checkDockerfile(VAULT, vault), [])
  // The same file anywhere else still needs a non-root USER.
  assert.deepEqual(checkDockerfile('docker/backup/Dockerfile', vault), [
    'docker/backup/Dockerfile:1: the final stage sets no USER, so the image runs as root',
  ])
  // An explicit USER root is not covered by the exception.
  assert.deepEqual(checkDockerfile(VAULT, `${vault}USER root\n`), [
    `${VAULT}: the final stage runs as root (USER root)`,
  ])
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

test('runCli exits 0 for a clean repository given by --root', () => {
  const dir = tempRepo({ Dockerfile: GOOD, 'docker/backup/Dockerfile': GOOD, 'docker/vault/Dockerfile': GOOD })
  const lines = []
  assert.equal(runCli({ argv: ['--root', dir], log: (line) => lines.push(line), error: () => {} }), 0)
  assert.match(
    lines[0],
    /3 Dockerfile\(s\) pinned by digest, final stages non-root, no secret build arguments, only cache mounts, copied files moded for the non-root user/,
  )
})

test('runCli exits 1 listing every problem, reading the working directory without --root', () => {
  const dir = tempRepo({ Dockerfile: GOOD.replace('USER node', 'USER root') })
  const errors = []
  assert.equal(runCli({ argv: ['--root'], cwd: dir, log: () => {}, error: (line) => errors.push(line) }), 1)
  assert.deepEqual(errors, [
    'Dockerfile: the final stage runs as root (USER root)',
    'docker/backup/Dockerfile: file not found',
    'docker/vault/Dockerfile: file not found',
    'dockerfiles:check: 3 problem(s)',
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
