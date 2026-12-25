// Unit tests for the workflow runner guard `scripts/check-ci-runners.mjs` (#834).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  checkRepository,
  checkSetupScript,
  checkWorkflow,
  HOSTED_RUNS_ON,
  parseRunsOn,
  runCli,
  SELF_HOSTED_JOBS,
  SELF_HOSTED_RUNS_ON,
  SELF_HOSTED_SHARDS_DEFAULT,
  SELF_HOSTED_WORKFLOW,
  SETUP_FORBIDDEN,
  SETUP_ISOLATION,
  SETUP_SCRIPT,
} from '../../../../scripts/check-ci-runners.mjs'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..')
const SETUP_SOURCE = fs.readFileSync(path.join(REPO_ROOT, SETUP_SCRIPT), 'utf8')

function job(name, runsOn) {
  return `  ${name}:\n    name: ${name}\n    runs-on: ${runsOn}\n    steps:\n      - run: echo ${name}\n`
}

// The jobs of ci.yml that stay on GitHub-hosted runners whatever the variables say (#1385).
const HOSTED_CI_JOBS = ['changes', 'gate', 'browser-smoke', 'image-smoke', 'perf']

function ciWorkflow(overrides = {}) {
  const jobs = [...HOSTED_CI_JOBS, ...SELF_HOSTED_JOBS]
    .map((name) =>
      job(name, overrides[name] ?? (SELF_HOSTED_JOBS.includes(name) ? SELF_HOSTED_RUNS_ON : HOSTED_RUNS_ON)),
    )
    .join('\n')
  return `# CI\nname: CI\non:\n  pull_request:\n  push:\njobs:\n${jobs}`
}

function tempRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-ci-runners-'))
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
    fs.writeFileSync(path.join(dir, name), content)
  }
  return dir
}

test('the repository workflows pass', () => {
  assert.deepEqual(checkRepository(REPO_ROOT).errors, [])
})

test('the expression sends only pushes and same-repository PRs to vereino-ci, behind CI_SELF_HOSTED', () => {
  assert.match(SELF_HOSTED_RUNS_ON, /^\$\{\{ vars\.CI_SELF_HOSTED == 'true' && /)
  assert.match(SELF_HOSTED_RUNS_ON, /github\.event_name == 'push' \|\| \(github\.event_name == 'pull_request' && /)
  assert.match(SELF_HOSTED_RUNS_ON, /github\.event\.pull_request\.head\.repo\.full_name == github\.repository/)
  assert.match(SELF_HOSTED_RUNS_ON, /\|\| 'ubuntu-latest' \}\}$/)
})

test('the expression keeps dependency-bot branches and actors on GitHub-hosted runners', () => {
  assert.ok(SELF_HOSTED_RUNS_ON.includes("!startsWith(github.head_ref, 'renovate/')"))
  assert.ok(SELF_HOSTED_RUNS_ON.includes("!startsWith(github.head_ref, 'dependabot/')"))
  assert.ok(SELF_HOSTED_RUNS_ON.includes(`!contains(fromJSON('["renovate[bot]","dependabot[bot]"]'), github.actor)`))
  assert.ok(
    SELF_HOSTED_RUNS_ON.includes(`!contains(fromJSON('["renovate[bot]","dependabot[bot]"]'), github.triggering_actor)`),
  )
  const withoutBotGuard = SELF_HOSTED_RUNS_ON.replace(" && !startsWith(github.head_ref, 'renovate/')", '')
  assert.equal(checkWorkflow(SELF_HOSTED_WORKFLOW, ciWorkflow({ 'integration-shard': withoutBotGuard })).length, 2)
})

test('the expression keeps every merge-train batch on GitHub-hosted runners (#2008)', () => {
  assert.ok(SELF_HOSTED_RUNS_ON.includes(" && !startsWith(github.ref, 'refs/heads/merge-train/') && "))
  const withoutTrainGuard = SELF_HOSTED_RUNS_ON.replace(" && !startsWith(github.ref, 'refs/heads/merge-train/')", '')
  assert.notEqual(withoutTrainGuard, SELF_HOSTED_RUNS_ON)
  assert.equal(checkWorkflow(SELF_HOSTED_WORKFLOW, ciWorkflow({ 'integration-shard': withoutTrainGuard })).length, 2)
})

test('the expression sends only the shards up to CI_SELF_HOSTED_SHARDS to vereino-ci, default 4 (#1385)', () => {
  assert.equal(SELF_HOSTED_SHARDS_DEFAULT, 4)
  assert.ok(
    SELF_HOSTED_RUNS_ON.includes(
      ') && matrix.shard <= fromJSON(vars.CI_SELF_HOSTED_SHARDS || \'4\') && fromJSON(\'["self-hosted","vereino-ci"]\') ||',
    ),
  )
  assert.deepEqual(SELF_HOSTED_JOBS, ['integration-shard'])
})

test('ci.yml splits the shards and keeps every other job on GitHub-hosted runners (#1385)', () => {
  const source = fs.readFileSync(path.join(REPO_ROOT, SELF_HOSTED_WORKFLOW), 'utf8')
  const entries = parseRunsOn(source)
  assert.deepEqual(
    entries.filter((entry) => entry.value !== HOSTED_RUNS_ON).map((entry) => [entry.job, entry.value]),
    [['integration-shard', SELF_HOSTED_RUNS_ON]],
  )
  for (const name of HOSTED_CI_JOBS) {
    assert.equal(entries.find((entry) => entry.job === name)?.value, HOSTED_RUNS_ON, name)
  }
})

test('parseRunsOn names the job of each runs-on and ignores keys outside jobs', () => {
  const source = [
    '# jobs:',
    'on:',
    '  push:',
    'runs-on: top-level',
    'jobs:',
    '  # a comment',
    '  build:',
    '    runs-on: ubuntu-latest  ',
    '    strategy:',
    '      matrix:',
    '        runs-on: nested',
    '  test-2:\r',
    '    runs-on: x',
    'env:',
    '  A: 1',
  ].join('\n')
  assert.deepEqual(parseRunsOn(source), [
    { job: null, line: 4, value: 'top-level' },
    { job: 'build', line: 8, value: 'ubuntu-latest' },
    { job: 'build', line: 11, value: 'nested' },
    { job: 'test-2', line: 13, value: 'x' },
  ])
})

test('ci.yml passes with hosted jobs and the expression on every self-hosted job', () => {
  assert.deepEqual(checkWorkflow(SELF_HOSTED_WORKFLOW, ciWorkflow()), [])
})

test('ci.yml fails on another runner value, a missing expression or a missing job', () => {
  const tampered = SELF_HOSTED_RUNS_ON.replace("github.event_name == 'push' || ", '')
  assert.deepEqual(checkWorkflow(SELF_HOSTED_WORKFLOW, ciWorkflow({ 'integration-shard': tampered })), [
    `${SELF_HOSTED_WORKFLOW}:39 (job integration-shard): runs-on must be ubuntu-latest or the self-hosted expression of scripts/check-ci-runners.mjs`,
    `${SELF_HOSTED_WORKFLOW}:39 (job integration-shard): must use the self-hosted expression`,
  ])
  const unsplit = SELF_HOSTED_RUNS_ON.replace(/ && matrix\.shard <= fromJSON\([^)]*\)/, '')
  assert.notEqual(unsplit, SELF_HOSTED_RUNS_ON)
  assert.equal(checkWorkflow(SELF_HOSTED_WORKFLOW, ciWorkflow({ 'integration-shard': unsplit })).length, 2)
  assert.deepEqual(checkWorkflow(SELF_HOSTED_WORKFLOW, ciWorkflow({ 'integration-shard': HOSTED_RUNS_ON })), [
    `${SELF_HOSTED_WORKFLOW}:39 (job integration-shard): must use the self-hosted expression`,
  ])
  const withoutShards = ciWorkflow().replace(job('integration-shard', SELF_HOSTED_RUNS_ON), '')
  assert.deepEqual(checkWorkflow(SELF_HOSTED_WORKFLOW, withoutShards), [
    `${SELF_HOSTED_WORKFLOW}: job integration-shard has no runs-on`,
  ])
})

test('ci.yml refuses the self-hosted expression on any job but the shards (#1385)', () => {
  assert.deepEqual(
    checkWorkflow(SELF_HOSTED_WORKFLOW, ciWorkflow({ gate: SELF_HOSTED_RUNS_ON, perf: '[self-hosted]' })),
    [
      `${SELF_HOSTED_WORKFLOW}:15 (job gate): runs-on must be ubuntu-latest (only integration-shard may use self-hosted runners)`,
      `${SELF_HOSTED_WORKFLOW}:33 (job perf): runs-on must be ubuntu-latest (only integration-shard may use self-hosted runners)`,
    ],
  )
  assert.deepEqual(
    checkWorkflow(
      SELF_HOSTED_WORKFLOW,
      `runs-on: ${SELF_HOSTED_RUNS_ON}\njobs:\n${job('integration-shard', SELF_HOSTED_RUNS_ON)}`,
    ),
    [`${SELF_HOSTED_WORKFLOW}:1: runs-on must be ubuntu-latest (only integration-shard may use self-hosted runners)`],
  )
})

test('another workflow may not use the expression or name a self-hosted runner anywhere', () => {
  const source = `on:\n  pull_request_target:\njobs:\n${job('train', SELF_HOSTED_RUNS_ON)}${job('b', '[self-hosted]')}  c:\n    env:\n      LABEL: vereino-ci\n    # vereino-ci in a comment is fine\n`
  assert.deepEqual(checkWorkflow('.github/workflows/merge-train.yml', source), [
    '.github/workflows/merge-train.yml:6 (job train): runs-on must be ubuntu-latest (only .github/workflows/ci.yml may use self-hosted runners)',
    '.github/workflows/merge-train.yml:11 (job b): runs-on must be ubuntu-latest (only .github/workflows/ci.yml may use self-hosted runners)',
    '.github/workflows/merge-train.yml:16: names a self-hosted runner outside runs-on',
  ])
  assert.deepEqual(checkWorkflow('.github/workflows/top.yml', 'runs-on: macos-latest\n'), [
    '.github/workflows/top.yml:1: runs-on must be ubuntu-latest (only .github/workflows/ci.yml may use self-hosted runners)',
  ])
})

test('the setup script keeps every isolation line', () => {
  assert.deepEqual(checkSetupScript(SETUP_SOURCE), [])
})

test('checkSetupScript names each isolation line that is gone', () => {
  const opened = SETUP_SOURCE.replace('chmod 0750 "$home"', 'chmod 0755 "$home"').replaceAll('  audit_subids\n', '')
  assert.deepEqual(checkSetupScript(opened), [
    `${SETUP_SCRIPT}: missing \`chmod 0750 "$home"\` (${SETUP_ISOLATION[0].why})`,
    `${SETUP_SCRIPT}: missing \`audit_homes; audit_subids\` (install and status audit homes and subordinate ID ranges)`,
  ])
  assert.equal(checkSetupScript('').length, SETUP_ISOLATION.length)
})

test('checkSetupScript reports a setup that no longer cleans up after bot-branch jobs', () => {
  const unhooked = SETUP_SOURCE.replace('Environment=ACTIONS_RUNNER_HOOK_JOB_COMPLETED=', 'Environment=UNUSED=')
    .replace('renovate/*|dependabot/*) bot=yes', 'renovate/*) bot=yes')
    .replace('docker builder prune --all --force', 'true')
  assert.deepEqual(
    checkSetupScript(unhooked).map((problem) => problem.slice(problem.lastIndexOf('(') + 1, -1)),
    [
      'the Docker state of a bot-branch job is removed when it ends',
      'the job-completed hook recognises the dependency-bot branches',
      'no build cache layer of a bot-branch job reaches a later build',
    ],
  )
})

test("checkSetupScript requires the bind of the runner user's runtime directory and refuses all of /run/user (#1336)", () => {
  const unbound = SETUP_SOURCE.replace('BindPaths=/run/user/$uid\n', '')
  assert.deepEqual(checkSetupScript(unbound), [
    `${SETUP_SCRIPT}: missing \`BindPaths=/run/user/$uid\` (${SETUP_ISOLATION[5].why})`,
  ])
  assert.match(SETUP_ISOLATION[5].why, /rootless Docker socket/)
  for (const wide of ['BindPaths=/run/user', 'BindPaths=/run/user/', 'BindReadOnlyPaths=-/run/user ']) {
    const opened = SETUP_SOURCE.replace('BindPaths=/run/user/$uid\n', `BindPaths=/run/user/$uid\n${wide}\n`)
    assert.deepEqual(checkSetupScript(opened), [
      `${SETUP_SCRIPT}: \`${wide.trim()}\` is not allowed (${SETUP_FORBIDDEN[0].why})`,
    ])
  }
})

test('checkRepository reads .yml and .yaml files and requires ci.yml and the setup script', () => {
  const good = tempRepo({
    [SETUP_SCRIPT]: SETUP_SOURCE,
    [SELF_HOSTED_WORKFLOW]: ciWorkflow(),
    '.github/workflows/other.yaml': `jobs:\n${job('x', HOSTED_RUNS_ON)}`,
    '.github/workflows/README.md': 'self-hosted',
  })
  assert.deepEqual(checkRepository(good), { files: 2, errors: [] })
  const noCi = tempRepo({ '.github/workflows/other.yml': `jobs:\n${job('x', 'self-hosted')}` })
  assert.deepEqual(checkRepository(noCi), {
    files: 1,
    errors: [
      '.github/workflows/other.yml:4 (job x): runs-on must be ubuntu-latest (only .github/workflows/ci.yml may use self-hosted runners)',
      `${SELF_HOSTED_WORKFLOW}: file not found`,
      `${SETUP_SCRIPT}: file not found`,
    ],
  })
  assert.deepEqual(checkRepository(tempRepo({})), { files: 0, errors: ['.github/workflows: directory not found'] })
})

test('runCli reports success, problems and honours --root', () => {
  const lines = []
  const errors = []
  const log = (line) => lines.push(line)
  const error = (line) => errors.push(line)
  assert.equal(runCli({ argv: [], cwd: REPO_ROOT, log, error }), 0)
  assert.match(lines[0], /^ci-runners:check: \d+ workflow\(s\)/)
  const bad = tempRepo({
    [SETUP_SCRIPT]: SETUP_SOURCE,
    [SELF_HOSTED_WORKFLOW]: ciWorkflow({ 'integration-shard': '[self-hosted]' }),
  })
  assert.equal(runCli({ argv: ['--root', bad], cwd: REPO_ROOT, log, error }), 1)
  assert.equal(errors.at(-1), 'ci-runners:check: 2 problem(s)')
  assert.equal(runCli({ argv: ['--root'], cwd: bad, log, error }), 1)
  // The default writers print to the console.
  assert.equal(runCli({ argv: ['--root', REPO_ROOT] }), 0)
  assert.equal(runCli({ argv: ['--root', bad] }), 1)
})
