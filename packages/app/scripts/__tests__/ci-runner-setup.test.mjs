// Unit tests for the runner setup `scripts/ci-runner-setup.sh` (#834): the names one runner instance derives from
// INSTANCE, its subordinate ID range, its toolchain versions, the files it writes and its isolation audits. The script
// is sourced in bash (it runs no command then) with its root-only commands replaced by shell functions.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..')
const SCRIPT = path.join(REPO_ROOT, 'scripts/ci-runner-setup.sh')

/** Runs `body` in bash after sourcing the script with `env` (and nothing else of the caller's environment). */
function bash(body, env = {}) {
  const result = spawnSync('bash', ['-c', `source "$SCRIPT"\n${body}`], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', SCRIPT, ...env },
  })
  return { status: result.status, stdout: result.stdout, stderr: result.stderr }
}

function config(env) {
  const { status, stdout, stderr } = bash('cmd_config', env)
  assert.equal(status, 0, stderr)
  return Object.fromEntries(
    stdout
      .trim()
      .split('\n')
      .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
  )
}

function tempDir(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-runner-setup-'))
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
    fs.writeFileSync(path.join(dir, name), content)
  }
  return dir
}

/** A PATH directory with only the named tools, linked from this machine's PATH, so it holds no Node anywhere. */
function pathWithOnly(tools) {
  const dir = tempDir()
  for (const tool of tools) {
    const found = spawnSync('bash', ['-c', `command -v ${tool}`], { encoding: 'utf8' }).stdout.trim()
    assert.ok(found.startsWith('/'), `${tool} is installed`)
    fs.symlinkSync(found, path.join(dir, tool))
  }
  return dir
}

/** Writes the units, helpers and AppArmor profiles of one instance into a temporary directory and returns it. */
function render(env, files = {}) {
  const dir = tempDir(files)
  const { status, stderr } = bash(
    [
      'set -euo pipefail',
      'UNIT_DIR="$OUT/units"; LIBEXEC_DIR="$OUT/libexec"; APPARMOR_DIR="$OUT/aa"; mkdir -p "$APPARMOR_DIR"',
      'ci_uid() { echo 1234; }; ci_home() { echo "/home/$CI_USER"; }; systemctl() { :; }; apparmor_parser() { :; }',
      'check_settings; install_units >/dev/null; install_helpers; write_apparmor_profiles >/dev/null',
    ].join('\n'),
    { OUT: dir, ...env },
  )
  assert.equal(status, 0, stderr)
  return dir
}

function listFiles(dir) {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)))
    .sort()
}

test('the defaults build the Vereino instance', () => {
  const values = config({})
  assert.equal(values.instance, 'vereino-ci')
  assert.equal(values.user, 'vereino-ci')
  assert.equal(values.repo, 'wladku/Vereino')
  assert.equal(values.labels, '["self-hosted","Linux","X64","vereino-ci"]')
  assert.equal(values.token_file, '/etc/vereino-ci/github-token')
  assert.equal(values.opt_dir, '/opt/vereino-ci')
  assert.equal(values.libexec_dir, '/usr/local/libexec/vereino-ci')
  assert.equal(values.run_dir, '/run/vereino-ci')
  assert.equal(values.runner_unit, 'vereino-ci-runner@.service')
  assert.equal(values.prune_timer, 'vereino-ci-prune.timer')
  assert.equal(values.slice_dropin, 'user-<uid>.slice.d/50-vereino-ci.conf')
  assert.equal(values.apparmor_profiles, 'vereino-ci-rootlesskit vereino-ci-browsers')
  assert.equal(values.node_major, fs.readFileSync(path.join(REPO_ROOT, '.nvmrc'), 'utf8').trim())
  assert.match(values.playwright_version, /^\d+\.\d+\.\d+$/)
  assert.equal(values.hook_path, '/usr/bin:/bin')
  const manifest = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'))
  assert.equal(values.package_manager, manifest.packageManager)
})

test('INSTANCE derives every name; another instance must name its repository', () => {
  const values = config({ INSTANCE: 'other-ci', REPO: 'owner/repo', SUBID_START: '2000000', CI_USER: 'other-runner' })
  assert.equal(values.user, 'other-runner')
  assert.equal(values.repo, 'owner/repo')
  assert.equal(values.labels, '["self-hosted","Linux","X64","other-ci"]')
  assert.equal(values.token_file, '/etc/other-ci/github-token')
  assert.equal(values.opt_dir, '/opt/other-ci')
  assert.equal(values.runner_unit, 'other-ci-runner@.service')
  assert.equal(values.prune_timer, 'other-ci-prune.timer')
  assert.equal(values.apparmor_profiles, 'other-ci-rootlesskit other-ci-browsers')
  assert.equal(values.subids, '2000000-2065535')
  const cases = [
    [{ INSTANCE: 'other-ci' }, /INSTANCE=other-ci needs REPO=<owner>\/<name>/],
    [{ INSTANCE: 'Other CI', REPO: 'o/r' }, /INSTANCE must be/],
    [{ CI_USER: 'root;x' }, /CI_USER must be/],
    [{ REPO: 'no-slash' }, /REPO must be/],
    [{ SLOTS: '0' }, /SLOTS must be/],
    [{ SUBID_START: 'x' }, /SUBID_START must be/],
    [{ NODE_MAJOR: 'v24' }, /NODE_MAJOR must be/],
    [{ PLAYWRIGHT_VERSION: '1.58' }, /PLAYWRIGHT_VERSION must be/],
    [{ HOOK_PATH: 'usr/bin' }, /HOOK_PATH must be/],
    [{ HOOK_PATH: '/usr/bin:$(x)' }, /HOOK_PATH must be/],
  ]
  for (const [env, message] of cases) {
    const { status, stderr } = bash('check_settings', env)
    assert.equal(status, 1, JSON.stringify(env))
    assert.match(stderr, message)
  }
})

test('next_subid_start picks the first free block at or above 1000000 in both files', () => {
  const dir = tempDir({
    people: 'wkuc:100000:65536\n',
    vereino: 'wkuc:100000:65536\nvereino-ci:1000000:65536\n',
    gaps: 'a:1000000:65536\nb:1131072:65536\nc:1065536:1000\n# comment\n',
  })
  const next = (...files) =>
    bash(`next_subid_start ${files.map((file) => `"${path.join(dir, file)}"`).join(' ')}`).stdout.trim()
  assert.equal(next(), '1000000')
  assert.equal(next('missing'), '1000000')
  assert.equal(next('people'), '1000000')
  assert.equal(next('people', 'vereino'), '1065536')
  // c ends at 1066536, so the block 1066536-1132071 still meets b; the first free one starts where b ends.
  assert.equal(next('gaps'), '1196608')
})

test('subid_overlaps names the users whose range meets the instance user', () => {
  const dir = tempDir({ subuid: 'a:1000000:65536\nb:1065536:65536\nc:1065535:2\nd:900000:100000\n' })
  const overlaps = (user) =>
    bash(`subid_overlaps ${user} "${path.join(dir, 'subuid')}"`)
      .stdout.trim()
      .split('\n')
      .filter(Boolean)
  assert.deepEqual(overlaps('a'), ['c'])
  assert.deepEqual(overlaps('b'), ['c'])
  assert.deepEqual(overlaps('d'), [])
  assert.equal(bash('subid_overlaps a /nonexistent; echo "status $?"').stdout.trim(), 'status 0')
})

test('the toolchain versions come from the overrides or the target repository', () => {
  const empty = tempDir()
  const pinned = tempDir({
    '.nvmrc': 'v22\n',
    'packages/app/package.json': '{ "devDependencies": { "@playwright/test": "^1.50.1" } }',
  })
  const broken = tempDir({ '.nvmrc': '22.11.0\n', 'packages/app/package.json': '{}' })
  assert.equal(bash('node_major', { REPO_ROOT: pinned }).stdout, '22\n')
  assert.equal(bash('node_major', { REPO_ROOT: empty, NODE_MAJOR: '20' }).stdout, '20\n')
  assert.match(bash('node_major', { REPO_ROOT: empty }).stderr, /no .*\.nvmrc: set NODE_MAJOR/)
  assert.match(bash('node_major', { REPO_ROOT: broken }).stderr, /must hold a major version: set NODE_MAJOR/)
  assert.equal(bash('playwright_version', { REPO_ROOT: pinned }).stdout, '1.50.1\n')
  assert.equal(bash('playwright_version', { REPO_ROOT: empty, PLAYWRIGHT_VERSION: '1.49.0' }).stdout, '1.49.0\n')
  assert.deepEqual(bash('playwright_version', { REPO_ROOT: empty }), { status: 0, stdout: '', stderr: '' })
  assert.match(
    bash('playwright_version', { REPO_ROOT: broken }).stderr,
    /no @playwright\/test version in .*: set PLAYWRIGHT_VERSION/,
  )
  const skipped = bash('npx() { echo npx "$@"; }; install_browser_libraries', { REPO_ROOT: empty })
  assert.match(skipped.stdout, /skipping the browser libraries/)
  assert.doesNotMatch(skipped.stdout, /npx/)
})

test('the default instance writes the Vereino units, helpers and profiles', () => {
  const dir = render({})
  assert.deepEqual(listFiles(dir), [
    'aa/vereino-ci-browsers',
    'aa/vereino-ci-rootlesskit',
    'libexec/jit-config',
    'libexec/job-completed.sh',
    'libexec/job-started.sh',
    'libexec/reset-slot',
    'libexec/run-slot',
    'units/user-1234.slice.d/50-vereino-ci.conf',
    'units/vereino-ci-prune.service',
    'units/vereino-ci-prune.timer',
    'units/vereino-ci-runner@.service',
  ])
  const unit = fs.readFileSync(path.join(dir, 'units/vereino-ci-runner@.service'), 'utf8')
  assert.match(unit, /^Description=Vereino CI runner slot %i \(ephemeral, one job per registration\)$/m)
  assert.match(unit, /^ProtectHome=tmpfs$/m)
  assert.match(unit, /^BindPaths=\/home\/vereino-ci$/m)
  // ProtectHome=tmpfs also hides /run/user: only the runner user's runtime directory, with its rootless Docker socket,
  // is bound back in, never /run/user as a whole (#1336).
  assert.deepEqual(unit.match(/^Bind(ReadOnly)?Paths=.*$/gm), [
    'BindPaths=/home/vereino-ci',
    'BindPaths=/run/user/1234',
  ])
  assert.match(unit, /^Environment=DOCKER_HOST=unix:\/\/\/run\/user\/1234\/docker\.sock$/m)
  assert.match(unit, /^Environment=HOME=\/home\/vereino-ci\/runners\/%i\/home$/m)
  assert.match(unit, /^Environment=ACTIONS_RUNNER_HOOK_JOB_STARTED=.*\/libexec\/job-started\.sh$/m)
  assert.match(unit, /^Environment=ACTIONS_RUNNER_HOOK_JOB_COMPLETED=.*\/libexec\/job-completed\.sh$/m)
  // The slot is rebuilt as root before the JIT configuration is fetched.
  assert.ok(unit.indexOf('reset-slot %i') > 0 && unit.indexOf('reset-slot %i') < unit.indexOf('jit-config %i'))
  // systemd changes to the working directory before every ExecStartPre: a missing one must not stop reset-slot (#1336).
  assert.match(unit, /^WorkingDirectory=-\/home\/vereino-ci\/runners\/%i$/m)
  const reset = fs.readFileSync(path.join(dir, 'libexec/reset-slot'), 'utf8')
  // reset-slot deletes the directory it was started in, so it leaves it before anything else and enters the new one
  // before Node runs (#1336).
  assert.match(reset, /^set -euo pipefail\ncd \/\n/m)
  assert.ok(reset.indexOf('cd "$dir"\nrunuser') > reset.indexOf('install -d -m 0750'))
  const run = fs.readFileSync(path.join(dir, 'libexec/run-slot'), 'utf8')
  assert.match(run, /^cd "\/home\/vereino-ci\/runners\/\$1"$/m)
  assert.ok(reset.includes('rm -rf --one-file-system "$dir"'))
  assert.ok(reset.includes('cp -a "/opt/vereino-ci/node" "$dir/.node"'))
  assert.ok(reset.includes('HOME=$dir/home'))
  assert.match(reset, /^ACTIONS_RUNNER_HOOK_JOB_STARTED=.*\/libexec\/job-started\.sh$/m)
  assert.match(reset, /^ACTIONS_RUNNER_HOOK_JOB_COMPLETED=.*\/libexec\/job-completed\.sh$/m)
  // The pinned package manager comes from the root-owned corepack cache, before the slot is handed to its user (#1336).
  assert.ok(reset.includes('cp -a "/opt/vereino-ci/corepack" "$dir/home/.cache/node/corepack"'))
  assert.ok(reset.indexOf('/opt/vereino-ci/corepack') < reset.indexOf('chown -R'))
  // Yarn's network settings reach the job twice, like DOCKER_HOST: from the unit and from the slot's .env (#1336).
  for (const setting of ['YARN_NETWORK_CONCURRENCY=16', 'YARN_HTTP_TIMEOUT=120000', 'YARN_HTTP_RETRY=5']) {
    assert.match(unit, new RegExp(`^Environment=${setting}$`, 'm'))
    assert.match(reset, new RegExp(`^${setting}$`, 'm'))
  }
  const jit = fs.readFileSync(path.join(dir, 'libexec/jit-config'), 'utf8')
  assert.ok(jit.includes(`--argjson labels '["self-hosted","Linux","X64","vereino-ci"]'`))
  assert.ok(jit.includes('[ -s "/etc/vereino-ci/github-token" ]'))
  assert.ok(jit.includes('"https://api.github.com/repos/wladku/Vereino/actions/runners/generate-jitconfig"'))
})

test("run-slot puts the slot's own Node first on the job's PATH, which run.sh never takes from .path (#1336)", () => {
  // A slot as reset-slot leaves it: the runner's run.sh (a stub printing what a job step would see), the slot's Node
  // with corepack, and the JIT configuration run-slot takes.
  const home = tempDir({
    'runners/3/run.sh': '#!/usr/bin/env bash\necho "args=$*"\necho "path=$PATH"\ncommand -v corepack\n',
    'runners/3/.node/bin/corepack': '#!/usr/bin/env bash\n',
    'run/slot-3.jit': 'encoded-config',
  })
  for (const name of ['runners/3/run.sh', 'runners/3/.node/bin/corepack']) fs.chmodSync(path.join(home, name), 0o755)
  const out = tempDir()
  const { status, stderr } = bash(
    [
      'set -euo pipefail',
      'LIBEXEC_DIR="$OUT/libexec"; RUN_DIR="$HOMEDIR/run"',
      'ci_home() { echo "$HOMEDIR"; }',
      'install_helpers',
    ].join('\n'),
    { OUT: out, HOMEDIR: home },
  )
  assert.equal(status, 0, stderr)
  // systemd's default PATH, as the unit has no Environment=PATH: no corepack on it.
  const result = spawnSync('bash', [path.join(out, 'libexec/run-slot'), '3'], {
    encoding: 'utf8',
    env: { PATH: '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin' },
  })
  assert.equal(result.status, 0, result.stderr)
  const slot = path.join(home, 'runners/3')
  assert.match(result.stdout, /^args=--jitconfig encoded-config$/m)
  assert.equal(result.stdout.match(/^path=(.*)$/m)?.[1], `${slot}/.node/bin:/usr/local/bin:/usr/bin:/bin`)
  assert.match(result.stdout, new RegExp(`^${slot}/\\.node/bin/corepack$`, 'm'))
  assert.equal(fs.existsSync(path.join(home, 'run/slot-3.jit')), false)
  // reset-slot writes the same PATH to the slot's .path.
  const reset = fs.readFileSync(path.join(out, 'libexec/reset-slot'), 'utf8')
  assert.ok(reset.includes('echo "$dir/.node/bin:/usr/local/bin:/usr/bin:/bin" > "$dir/.path"'))
})

test('every job hook path the runner reads ends in .sh, and a reinstall removes the extensionless hooks (#1336)', () => {
  const dir = render({}, { 'libexec/job-started': 'old\n', 'libexec/job-completed': 'old\n' })
  const files = listFiles(path.join(dir, 'libexec'))
  assert.ok(!files.includes('job-started') && !files.includes('job-completed'), files.join(' '))
  assert.ok(files.includes('job-started.sh') && files.includes('job-completed.sh'), files.join(' '))
  const unit = fs.readFileSync(path.join(dir, 'units/vereino-ci-runner@.service'), 'utf8')
  const reset = fs.readFileSync(path.join(dir, 'libexec/reset-slot'), 'utf8')
  const hookLines = (text) => text.split('\n').filter((line) => /ACTIONS_RUNNER_HOOK_JOB_/.test(line))
  // Runner 2.338.2 refuses a hook path without .sh, .ps1 or .js and fails every job before its first step.
  assert.equal(hookLines(unit).length, 2)
  assert.equal(hookLines(reset).length, 2)
  for (const line of [...hookLines(unit), ...hookLines(reset)]) {
    assert.match(line, /=\S+\/libexec\/job-(started|completed)\.sh$/, line)
    assert.ok(fs.existsSync(path.join(dir, 'libexec', path.basename(line.split('=').pop()))), line)
  }
  // The unit and the slot's .env name the same hooks.
  assert.deepEqual(
    hookLines(unit).map((line) => line.replace(/^Environment=/, '')),
    hookLines(reset),
  )
})

test('audit_hooks warns about an extensionless hook in the unit, a slot .env or LIBEXEC_DIR', () => {
  const fresh = render({})
  const unit = path.join(fresh, 'units/vereino-ci-runner@.service')
  // The script sets LIBEXEC_DIR itself, so the test sets it after sourcing (the host's own install is never read).
  const audit = (env) =>
    bash('LIBEXEC_DIR="$LIB"; audit_hooks "$UNIT" "$RUNNERS"', { LIB: path.join(fresh, 'libexec'), ...env })
  const clean = audit({ UNIT: unit, RUNNERS: path.join(fresh, 'runners') })
  assert.deepEqual(clean, { status: 0, stdout: '', stderr: '' })

  const old = tempDir({
    'unit.service': 'Environment=ACTIONS_RUNNER_HOOK_JOB_STARTED=/usr/local/libexec/vereino-ci/job-started\n',
    'runners/1/.env': 'HOME=/x\nACTIONS_RUNNER_HOOK_JOB_COMPLETED=/usr/local/libexec/vereino-ci/job-completed\n',
    'runners/2/.env': 'ACTIONS_RUNNER_HOOK_JOB_COMPLETED=/usr/local/libexec/vereino-ci/job-completed.sh\n',
    'libexec/job-started': 'old\n',
  })
  const result = audit({
    UNIT: path.join(old, 'unit.service'),
    RUNNERS: path.join(old, 'runners'),
    LIB: path.join(old, 'libexec'),
  })
  assert.equal(result.status, 1)
  assert.match(result.stdout, /unit\.service names a job hook without \.sh, \.ps1 or \.js/)
  assert.match(result.stdout, /runners\/1\/\.env names a job hook without/)
  assert.doesNotMatch(result.stdout, /runners\/2/)
  assert.match(result.stdout, /libexec\/job-started is the hook of an older install; rerun install/)
  assert.doesNotMatch(result.stdout, /job-completed is the hook/)
  // Without a runners directory only the unit is read; a missing unit is no finding.
  const unitOnly = audit({ UNIT: path.join(old, 'missing.service'), RUNNERS: '' })
  assert.deepEqual(unitOnly, { status: 0, stdout: '', stderr: '' })
})

test('audit_runtime_dir warns about a runner unit that hides the Docker socket (#1336)', () => {
  const fresh = render({})
  const old = tempDir({ 'unit.service': 'ProtectHome=tmpfs\nBindPaths=/home/vereino-ci\n# BindPaths=/run/user/1234\n' })
  const audit = (unit) => bash('audit_runtime_dir "$UNIT" 1234', { UNIT: unit })
  assert.deepEqual(audit(path.join(fresh, 'units/vereino-ci-runner@.service')), { status: 0, stdout: '', stderr: '' })
  const result = audit(path.join(old, 'unit.service'))
  assert.equal(result.status, 1)
  assert.match(
    result.stdout,
    /unit\.service does not bind \/run\/user\/1234 \(jobs see no Docker socket\); rerun install/,
  )
  // A missing unit is no finding; without a uid the instance user's is taken.
  assert.deepEqual(audit(path.join(old, 'missing.service')), { status: 0, stdout: '', stderr: '' })
  const byUser = bash('ci_uid() { echo 1234; }; audit_runtime_dir "$UNIT"', {
    UNIT: path.join(fresh, 'units/vereino-ci-runner@.service'),
  })
  assert.equal(byUser.status, 0, byUser.stdout)
})

/** Runs audit_slot_sockets with three running slots whose namespaces see the socket unless listed in `blind`. */
function slotSockets(blind, uidArg = '1234') {
  return bash(
    [
      'systemctl() {',
      '  case "$1" in',
      '    list-units) printf "%s loaded active running x\\n" $UNITS ;;',
      '    show) case "$5" in *@1.service) echo 101 ;; *@2.service) echo 102 ;; *@3.service) echo 0 ;; esac ;;',
      '  esac',
      '}',
      'nsenter() { echo "$*" >> "$OUT/calls"; case " $BLIND " in *" $2 "*) return 1 ;; esac; }',
      'ci_uid() { echo 1234; }',
      `audit_slot_sockets ${uidArg}`,
    ].join('\n'),
    {
      OUT: tempDir(),
      UNITS: 'vereino-ci-runner@1.service vereino-ci-runner@2.service vereino-ci-runner@3.service',
      BLIND: blind.join(' '),
    },
  )
}

test('audit_slot_sockets names each running slot that does not see the Docker socket (#1336)', () => {
  const clean = slotSockets([])
  assert.equal(clean.status, 0, clean.stdout)
  // Slot 3 has no main process (between two jobs) and is not counted.
  assert.match(clean.stdout, /Docker socket: seen by all 2 running slot\(s\)/)
  const blind = slotSockets(['102'], '')
  assert.equal(blind.status, 1)
  assert.match(blind.stdout, /vereino-ci-runner@2\.service sees no \/run\/user\/1234\/docker\.sock/)
  assert.doesNotMatch(blind.stdout, /runner@1\.service sees no|seen by all/)
  const none = bash('systemctl() { :; }; audit_slot_sockets 1234')
  assert.deepEqual(none, { status: 0, stdout: '', stderr: '' })
})

test('package_manager takes PACKAGE_MANAGER or the packageManager of the target repository', () => {
  const sha = `sha512.${'ab'.repeat(64)}`
  const pinned = tempDir({ 'package.json': `{\n  "name": "x",\n  "packageManager": "yarn@4.17.1+${sha}"\n}\n` })
  const none = tempDir({ 'package.json': '{ "name": "x" }' })
  const bad = tempDir({ 'package.json': '{ "packageManager": "yarn@latest" }' })
  assert.equal(bash('package_manager', { REPO_ROOT: pinned }).stdout, `yarn@4.17.1+${sha}\n`)
  assert.equal(bash('package_manager', { REPO_ROOT: none, PACKAGE_MANAGER: 'pnpm@9.1.0' }).stdout, 'pnpm@9.1.0\n')
  assert.deepEqual(bash('package_manager', { REPO_ROOT: none }), { status: 0, stdout: '', stderr: '' })
  assert.deepEqual(bash('package_manager', { REPO_ROOT: tempDir() }), { status: 0, stdout: '', stderr: '' })
  assert.match(bash('package_manager', { REPO_ROOT: bad }).stderr, /packageManager yarn@latest is not name@x\.y\.z/)
  const injected = bash('package_manager', { REPO_ROOT: none, PACKAGE_MANAGER: 'yarn@4.17.1;id' })
  assert.equal(injected.status, 1)
})

test('install_package_manager fills the root-owned corepack cache once per pinned release (#1336)', () => {
  const opt = tempDir({
    // A corepack stub: `install` puts the release named in ./package.json into COREPACK_HOME, as corepack does.
    'node/bin/corepack': [
      '#!/usr/bin/env bash',
      'echo "$*" >> "$CALLS"',
      'manager="$(grep -oE \'yarn@[0-9.]+\' package.json)"',
      'mkdir -p "$COREPACK_HOME/v1/yarn/${manager#yarn@}" && echo release > "$COREPACK_HOME/v1/yarn/${manager#yarn@}/yarn.js"',
    ].join('\n'),
  })
  fs.chmodSync(path.join(opt, 'node/bin/corepack'), 0o755)
  const calls = path.join(opt, 'calls')
  const run = (manager) =>
    bash('OPT_DIR="$OPT"; install_package_manager', {
      OPT: opt,
      CALLS: calls,
      PACKAGE_MANAGER: manager,
      REPO_ROOT: tempDir(),
    })
  const first = run('yarn@4.17.1')
  assert.equal(first.status, 0, first.stderr)
  assert.match(first.stdout, /provisioning yarn@4\.17\.1 in .*\/corepack/)
  assert.equal(fs.readFileSync(path.join(opt, 'corepack/v1/yarn/4.17.1/yarn.js'), 'utf8'), 'release\n')
  assert.equal(fs.readFileSync(path.join(opt, 'corepack/.package-manager'), 'utf8'), 'yarn@4.17.1\n')
  assert.equal(fs.statSync(path.join(opt, 'corepack/v1/yarn/4.17.1/yarn.js')).mode & 0o777, 0o644)
  // The same release again downloads nothing; a new one replaces the cache.
  assert.deepEqual(run('yarn@4.17.1'), { status: 0, stdout: '', stderr: '' })
  assert.equal(fs.readFileSync(calls, 'utf8'), 'install\n')
  assert.equal(run('yarn@4.18.0').status, 0)
  assert.deepEqual(fs.readdirSync(path.join(opt, 'corepack/v1/yarn')), ['4.18.0'])
  // Without a package manager the cache goes, so no slot gets a stale release.
  const skipped = run('')
  assert.match(skipped.stdout, /skipping the corepack cache/)
  assert.equal(fs.existsSync(path.join(opt, 'corepack')), false)
})

test("install_package_manager runs corepack with the provisioned Node when root's PATH has none (#1336)", () => {
  const opt = tempDir({
    // Like the real one, the corepack stub needs `node` from PATH; the stub Node runs it as a shell script.
    'node/bin/corepack': [
      '#!/usr/bin/env node',
      'echo "corepack $*" >> "$CALLS"',
      'mkdir -p "$COREPACK_HOME/v1/yarn/4.17.1" && echo release > "$COREPACK_HOME/v1/yarn/4.17.1/yarn.js"',
    ].join('\n'),
    'node/bin/node': ['#!/usr/bin/env bash', 'echo "node $(basename "$1")" >> "$CALLS"', 'exec bash "$@"'].join('\n'),
  })
  fs.chmodSync(path.join(opt, 'node/bin/corepack'), 0o755)
  fs.chmodSync(path.join(opt, 'node/bin/node'), 0o755)
  const calls = path.join(opt, 'calls')
  // Like sudo's secure_path on the CI host: no Node anywhere on it. The real secure_path will not do here, because a
  // hosted runner has Node in /usr/local/bin, so the PATH holds only the tools install_package_manager runs.
  const noNodePath = pathWithOnly(['bash', 'basename', 'cat', 'chmod', 'jq', 'mkdir', 'mktemp', 'mv', 'rm'])
  assert.notEqual(spawnSync('bash', ['-c', 'command -v node'], { env: { PATH: noNodePath } }).status, 0)
  const result = bash('OPT_DIR="$OPT"; install_package_manager', {
    PATH: noNodePath,
    OPT: opt,
    CALLS: calls,
    PACKAGE_MANAGER: 'yarn@4.17.1',
    REPO_ROOT: tempDir(),
  })
  assert.equal(result.status, 0, result.stderr)
  assert.equal(fs.readFileSync(calls, 'utf8'), 'node corepack\ncorepack install\n')
  assert.equal(fs.readFileSync(path.join(opt, 'corepack/.package-manager'), 'utf8'), 'yarn@4.17.1\n')
})

test('create_slot_dirs makes one directory per slot, owned by the runner user, mode 0750', () => {
  const home = tempDir()
  const user = os.userInfo().username
  fs.mkdirSync(path.join(home, 'runners', '2'), { recursive: true, mode: 0o755 })
  const { status, stderr } = bash('create_slot_dirs "$HOME_DIR"', { HOME_DIR: home, SLOTS: '3', CI_USER: user })
  assert.equal(status, 0, stderr)
  assert.deepEqual(fs.readdirSync(path.join(home, 'runners')).sort(), ['1', '2', '3'])
  for (const slot of ['1', '2', '3']) {
    const stat = fs.statSync(path.join(home, 'runners', slot))
    assert.equal(stat.mode & 0o777, 0o750, slot)
    assert.equal(stat.uid, os.userInfo().uid, slot)
  }
})

/** Runs cmd_start with a token file and a systemctl that fails for the slots in `failing`. */
function start(failing, slots = '4') {
  const dir = tempDir({ token: 'secret' })
  return bash(
    [
      'stat() { echo "root 600"; }',
      'systemctl() { echo "$*" >> "$OUT/calls"; case " $FAILING " in *" ${3#vereino-ci-runner@} "*) return 1 ;; esac; }',
      'cmd_start',
    ].join('\n'),
    {
      OUT: dir,
      TOKEN_FILE: path.join(dir, 'token'),
      SLOTS: slots,
      FAILING: failing.map((n) => `${n}.service`).join(' '),
    },
  )
}

test('start brings up every slot', () => {
  const result = start([])
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /started 4 slot\(s\)/)
})

test('start goes on after a slot that fails, names each failed one and fails at the end', () => {
  const result = start([1, 3])
  assert.equal(result.status, 1)
  assert.match(result.stdout, /slot 1 did not start; see: journalctl -u vereino-ci-runner@1 -n 50/)
  assert.match(result.stdout, /slot 3 did not start; see: journalctl -u vereino-ci-runner@3 -n 50/)
  assert.doesNotMatch(result.stdout, /slot [24] did not start/)
  assert.match(result.stderr, /ERROR: 2 of 4 slot\(s\) started; failed: 1 3/)
})

test('another instance writes only its own names', () => {
  const dir = render({ INSTANCE: 'other-ci', REPO: 'owner/repo' })
  assert.deepEqual(listFiles(dir), [
    'aa/other-ci-browsers',
    'aa/other-ci-rootlesskit',
    'libexec/jit-config',
    'libexec/job-completed.sh',
    'libexec/job-started.sh',
    'libexec/reset-slot',
    'libexec/run-slot',
    'units/other-ci-prune.service',
    'units/other-ci-prune.timer',
    'units/other-ci-runner@.service',
    'units/user-1234.slice.d/50-other-ci.conf',
  ])
  for (const file of listFiles(dir)) {
    assert.doesNotMatch(fs.readFileSync(path.join(dir, file), 'utf8'), /vereino/i, file)
  }
  const browsers = fs.readFileSync(path.join(dir, 'aa/other-ci-browsers'), 'utf8')
  assert.match(browsers, /^profile other-ci-browsers \/home\/other-ci\/\*\*\//m)
})

test('the rootlesskit profile is left out while another profile attaches to rootlesskit', () => {
  const distro = 'profile rootlesskit /usr/bin/rootlesskit flags=(unconfined) {\n  userns,\n}\n'
  const own = 'profile other-ci-rootlesskit /usr/bin/rootlesskit flags=(unconfined) {\n}\n'
  const dir = render(
    { INSTANCE: 'other-ci', REPO: 'owner/repo' },
    { 'aa/rootlesskit': distro, 'aa/other-ci-rootlesskit': own },
  )
  assert.deepEqual(listFiles(path.join(dir, 'aa')), ['other-ci-browsers', 'rootlesskit'])
  // Its own earlier profile does not count as another one.
  const again = render(
    { INSTANCE: 'other-ci', REPO: 'owner/repo' },
    { 'aa/other-ci-rootlesskit': own, 'aa/sub/x': distro },
  )
  assert.deepEqual(listFiles(path.join(again, 'aa')), ['other-ci-browsers', 'other-ci-rootlesskit', 'sub/x'])
})

test('audit_homes warns about every home open to others, the instances under /home included', () => {
  const dir = tempDir()
  const home = (name, mode) => {
    fs.mkdirSync(path.join(dir, name))
    fs.chmodSync(path.join(dir, name), mode)
    return path.join(dir, name)
  }
  const passwd = [
    `person:x:1000:1000::${home('person', 0o755)}:/bin/bash`,
    `closed:x:1001:1001::${home('closed', 0o750)}:/bin/bash`,
    `nobody:x:65534:65534::${home('nobody', 0o777)}:/usr/sbin/nologin`,
    `daemon:x:1:1::${home('daemon', 0o755)}:/usr/sbin/nologin`,
    'gone:x:1002:1002::/nonexistent/gone:/bin/bash',
    'broken:x:abc',
  ].join('\n')
  fs.writeFileSync(path.join(dir, 'passwd'), `${passwd}\n`)
  // HOMES_DIR points away from the temporary directory, which may itself lie under /home.
  const { stdout } = bash(`HOMES_DIR=/nonexistent; audit_homes "${path.join(dir, 'passwd')}"`)
  assert.equal(
    stdout,
    `[ci-runner-setup] WARNING: ${dir}/person is open to other users (755); run: chmod o-rwx ${dir}/person\n`,
  )
  // A system user's home under /home is audited too: that is where the other runner instances live.
  const homes = path.join(dir, 'homes')
  fs.mkdirSync(path.join(homes, 'other-ci'), { recursive: true })
  fs.chmodSync(path.join(homes, 'other-ci'), 0o755)
  fs.writeFileSync(path.join(dir, 'instance'), `other-ci:x:990:990::${homes}/other-ci:/usr/sbin/nologin\n`)
  assert.match(
    bash(`HOMES_DIR="${homes}"; audit_homes "${path.join(dir, 'instance')}"`).stdout,
    /WARNING: .*\/homes\/other-ci is open/,
  )
  assert.equal(
    bash(`HOMES_DIR=/nonexistent; audit_homes "${path.join(dir, 'instance')}"`).stdout,
    '[ci-runner-setup] home directories: none open to other users\n',
  )
  fs.writeFileSync(path.join(dir, 'passwd'), `closed:x:1001:1001::${dir}/closed:/bin/bash\n`)
  assert.equal(
    bash(`HOMES_DIR=/nonexistent; audit_homes "${path.join(dir, 'passwd')}"`).stdout,
    '[ci-runner-setup] home directories: none open to other users\n',
  )
})

test('audit_subids warns when the instance user shares subordinate IDs', () => {
  const { stdout } = bash('subid_overlaps() { [ "$2" = /etc/subuid ] && printf "a\\nb\\n"; return 0; }; audit_subids', {
    CI_USER: 'other-ci',
  })
  assert.equal(
    stdout,
    '[ci-runner-setup] WARNING: the range of other-ci in /etc/subuid overlaps the range of: a b (give each user its own range)\n',
  )
  assert.equal(bash('subid_overlaps() { return 0; }; audit_subids').stdout, '')
})

test('the script prints its usage without a command and runs nothing when sourced', () => {
  const usage = spawnSync('bash', [SCRIPT], { encoding: 'utf8' })
  assert.equal(usage.status, 2)
  assert.match(usage.stdout, /scripts\/ci-runner-setup\.sh config/)
  assert.equal(bash('echo sourced').stdout, 'sourced\n')
})

/** Runs the rendered job-started hook with a GitHub job environment and an event payload. */
function jobStarted(dir, env, payload) {
  const event = path.join(dir, 'event.json')
  fs.writeFileSync(event, JSON.stringify(payload))
  const result = spawnSync('bash', [path.join(dir, 'libexec/job-started.sh')], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', GITHUB_EVENT_PATH: event, ...env },
  })
  return { status: result.status, stderr: result.stderr }
}

test('the job-started hook admits only pushes and pull requests from the repository itself', (t) => {
  if (spawnSync('jq', ['--version']).status !== 0) {
    t.skip('jq is not installed')
    return
  }
  const dir = render({})
  const repo = 'wladku/Vereino'
  const pr = (head) => ({ pull_request: { head: { repo: { full_name: head } } } })
  assert.equal(jobStarted(dir, { GITHUB_REPOSITORY: repo, GITHUB_EVENT_NAME: 'push' }, {}).status, 0)
  assert.equal(jobStarted(dir, { GITHUB_REPOSITORY: repo, GITHUB_EVENT_NAME: 'pull_request' }, pr(repo)).status, 0)
  const fork = jobStarted(dir, { GITHUB_REPOSITORY: repo, GITHUB_EVENT_NAME: 'pull_request' }, pr('someone/Vereino'))
  assert.equal(fork.status, 1)
  assert.match(fork.stderr, /refused this job: pull request from someone\/Vereino/)
  assert.equal(jobStarted(dir, { GITHUB_REPOSITORY: repo, GITHUB_EVENT_NAME: 'pull_request' }, {}).status, 1)
  for (const name of ['pull_request_target', 'workflow_dispatch', 'issue_comment', '']) {
    assert.equal(jobStarted(dir, { GITHUB_REPOSITORY: repo, GITHUB_EVENT_NAME: name }, pr(repo)).status, 1, name)
  }
  assert.equal(jobStarted(dir, { GITHUB_REPOSITORY: 'other/repo', GITHUB_EVENT_NAME: 'push' }, {}).status, 1)
  const noPayload = spawnSync('bash', [path.join(dir, 'libexec/job-started.sh')], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', GITHUB_REPOSITORY: repo, GITHUB_EVENT_NAME: 'push' },
  })
  assert.equal(noPayload.status, 1)
})

test("another instance's hook names its own repository", (t) => {
  if (spawnSync('jq', ['--version']).status !== 0) {
    t.skip('jq is not installed')
    return
  }
  const dir = render({ INSTANCE: 'other-ci', REPO: 'owner/repo' })
  assert.equal(jobStarted(dir, { GITHUB_REPOSITORY: 'owner/repo', GITHUB_EVENT_NAME: 'push' }, {}).status, 0)
  assert.equal(jobStarted(dir, { GITHUB_REPOSITORY: 'wladku/Vereino', GITHUB_EVENT_NAME: 'push' }, {}).status, 1)
})

/**
 * Renders the hooks with HOOK_PATH starting at a directory of stub `docker` and `ps` commands, and returns a runner of
 * the job-completed hook. The stub `ps` shows the hook's parent chain as bash → Runner.Worker (pid 4242, started 100 s
 * ago) → init, or no Runner.Worker with FAKE_NO_WORKER; the stub `docker` lists the containers `old` (created an hour
 * ago) and `new` (created now), logs every call with its DOCKER_HOST and fails the commands named in FAKE_FAIL.
 */
function jobCompletedRunner() {
  const stubs = tempDir({
    'bin/ps': [
      '#!/usr/bin/env bash',
      'if [ "$1" = -u ]; then printf "%b" "${FAKE_WORKERS:-}"; exit 0; fi',
      'field="$2"; pid="$4"',
      'case "$field" in',
      '  comm=) [ "$pid" = 4242 ] && [ -z "${FAKE_NO_WORKER:-}" ] && echo Runner.Worker || echo bash ;;',
      '  etimes=) echo "  100" ;;',
      '  ppid=) if [ "$pid" = 4242 ]; then echo 1; elif [ -n "${FAKE_NO_WORKER:-}" ]; then echo 1; else echo " 4242"; fi ;;',
      'esac',
      '',
    ].join('\n'),
    'bin/docker': [
      '#!/usr/bin/env bash',
      'echo "$DOCKER_HOST $*" >> "$FAKE_LOG"',
      'case " ${FAKE_FAIL:-} " in *" $1 "*) exit 1 ;; esac',
      'case "$1" in',
      '  ps) printf "%s\\n" ${FAKE_CONTAINERS:-old new} ;;',
      '  inspect)',
      '    label="FAKE_LABEL_${4//-/_}"',
      '    case "$4" in old*) at="1 hour ago" ;; *) at=now ;; esac',
      '    if [ -n "${FAKE_BARE_INSPECT:-}" ]; then date -u -d "$at" +%Y-%m-%dT%H:%M:%S.123456789Z',
      '    else echo "$(date -u -d "$at" +%Y-%m-%dT%H:%M:%S.123456789Z) ${!label:-<no value>}"; fi ;;',
      'esac',
      '',
    ].join('\n'),
    // FAKE_EXE: "<pid>:<path> …", the executable of each worker FAKE_WORKERS lists.
    'bin/readlink': [
      '#!/usr/bin/env bash',
      'pid="${1#/proc/}"; pid="${pid%/exe}"',
      'for entry in ${FAKE_EXE:-}; do [ "${entry%%:*}" = "$pid" ] && echo "${entry#*:}"; done',
      'exit 0',
      '',
    ].join('\n'),
    // A job could put its own docker first on PATH; the hook must not use it.
    'job/docker': '#!/usr/bin/env bash\necho "job docker $*" >> "$FAKE_LOG"\n',
  })
  for (const name of ['bin/ps', 'bin/docker', 'bin/readlink', 'job/docker']) fs.chmodSync(path.join(stubs, name), 0o755)
  const dir = render({ HOOK_PATH: `${path.join(stubs, 'bin')}:/usr/bin:/bin` })
  return (env) => {
    const log = path.join(stubs, `log-${String(Math.random()).slice(2)}`)
    fs.writeFileSync(log, '')
    const result = spawnSync('bash', [path.join(dir, 'libexec/job-completed.sh')], {
      encoding: 'utf8',
      env: {
        PATH: `${path.join(stubs, 'job')}:${process.env.PATH ?? '/usr/bin:/bin'}`,
        DOCKER_HOST: 'unix:///job/chosen.sock',
        FAKE_LOG: log,
        ...env,
      },
    })
    return {
      status: result.status,
      stdout: result.stdout,
      stderr: result.stderr,
      calls: fs.readFileSync(log, 'utf8').split('\n').filter(Boolean),
    }
  }
}

test('the job-completed hook leaves the Docker state of every job but a bot branch alone', () => {
  const run = jobCompletedRunner()
  for (const env of [
    { GITHUB_EVENT_NAME: 'push', GITHUB_ACTOR: 'wladku' },
    { GITHUB_EVENT_NAME: 'pull_request', GITHUB_HEAD_REF: 'fix/issue-1-renovate/x', GITHUB_ACTOR: 'wladku' },
    { GITHUB_EVENT_NAME: 'push', GITHUB_ACTOR: 'merge-train[bot]' },
    { GITHUB_ACTOR: 'renovatebot' },
  ]) {
    assert.deepEqual(run(env), { status: 0, stdout: '', stderr: '', calls: [] }, JSON.stringify(env))
  }
})

test('after a bot-branch job the hook removes its containers, unused images, volumes, networks and build cache', () => {
  const run = jobCompletedRunner()
  const sock = `unix:///run/user/${String(process.getuid?.() ?? '')}/docker.sock`
  const expected = [
    `${sock} ps --all --quiet --no-trunc`,
    `${sock} inspect --format {{.Created}} {{index .Config.Labels "ci-runner.slot"}} old`,
    `${sock} inspect --format {{.Created}} {{index .Config.Labels "ci-runner.slot"}} new`,
    `${sock} rm --force --volumes new`,
    `${sock} image prune --all --force`,
    `${sock} volume prune --all --force`,
    `${sock} network prune --force`,
    `${sock} builder prune --all --force`,
  ]
  for (const env of [
    { GITHUB_HEAD_REF: 'renovate/docker-digests', GITHUB_ACTOR: 'renovate[bot]' },
    { GITHUB_HEAD_REF: 'dependabot/npm_and_yarn/x' },
    // A maintainer's rerun of a bot pull request still counts, and so does a bot actor on another branch.
    { GITHUB_HEAD_REF: 'renovate/lock-file-maintenance', GITHUB_ACTOR: 'wladku', GITHUB_TRIGGERING_ACTOR: 'wladku' },
    { GITHUB_HEAD_REF: 'chore/x', GITHUB_ACTOR: 'wladku', GITHUB_TRIGGERING_ACTOR: 'dependabot[bot]' },
  ]) {
    const result = run(env)
    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(result.calls, expected, JSON.stringify(env))
    assert.match(result.stdout, /bot-branch job removed: 1 container\(s\)/)
  }
  // Docker printing the creation time alone (no label part) still reads as no owner.
  const bare = run({ GITHUB_HEAD_REF: 'renovate/x', FAKE_BARE_INSPECT: '1', CI_RUNNER_SLOT: '2' })
  assert.deepEqual(bare.calls, expected)
})

test('a bot-branch job removes its own containers and keeps those of the jobs still running next to it (#1593)', () => {
  const run = jobCompletedRunner()
  const bot = {
    GITHUB_HEAD_REF: 'renovate/x',
    CI_RUNNER_SLOT: '2',
    // This job (4242, slot 2); slot 1's job, started before this one's containers; slot 5's, started 10 s ago; a
    // listener (no job); a worker whose path is unreadable, started a minute ago (it could own any later container).
    FAKE_WORKERS:
      '  4242   100 Runner.Worker\\n  5000   200 Runner.Worker\\n  6000    10 Runner.Worker\\n  7000   900 Runner.Listener\\n',
    FAKE_EXE:
      '4242:/h/runners/2/bin/Runner.Worker 5000:/h/runners/1/bin/Runner.Worker 6000:/h/runners/5/bin/Runner.Worker',
    FAKE_CONTAINERS: 'mine peer ryuk old old-forged old-orphan old-mine',
    FAKE_LABEL_mine: '2',
    FAKE_LABEL_peer: '1',
    FAKE_LABEL_old_forged: '5',
    FAKE_LABEL_old_orphan: '9',
    FAKE_LABEL_old_mine: '2',
  }
  const result = run(bot)
  assert.equal(result.status, 0, result.stderr)
  assert.ok(
    result.calls.some((call) => call.endsWith(' rm --force --volumes mine old-forged old-orphan old-mine')),
    result.calls.join('\n'),
  )
  assert.match(result.stdout, /removed: 4 container\(s\).*kept 2 container\(s\) of other running jobs/)
  // A worker whose slot cannot be read may own any container created after it started, whatever its label.
  const unknown = run({ ...bot, FAKE_EXE: '5000:/elsewhere', FAKE_WORKERS: '  5000   200 Runner.Worker\\n' })
  assert.ok(
    unknown.calls.some((call) => call.endsWith(' rm --force --volumes mine old-forged old-orphan old-mine')),
    unknown.calls.join('\n'),
  )
  assert.match(unknown.stdout, /kept 2 container\(s\)/)
  // Without a valid slot of its own the hook removes a slot-2 container only because no other job runs on slot 2.
  const noSlot = run({ ...bot, CI_RUNNER_SLOT: 'x', FAKE_LABEL_mine: '1' })
  assert.ok(
    noSlot.calls.some((call) => call.endsWith(' rm --force --volumes old-forged old-orphan old-mine')),
    noSlot.calls.join('\n'),
  )
  const listFails = run({ ...bot, FAKE_FAIL: 'ps' })
  assert.equal(listFails.status, 1)
})

test('without its Runner.Worker the hook removes every container; a failed step fails the hook', () => {
  const run = jobCompletedRunner()
  const bot = { GITHUB_HEAD_REF: 'renovate/x' }
  const orphan = run({ ...bot, FAKE_NO_WORKER: '1' })
  assert.equal(orphan.status, 0, orphan.stderr)
  assert.ok(
    orphan.calls.some((call) => call.endsWith(' rm --force --volumes old new')),
    orphan.calls.join('\n'),
  )
  const failing = run({ ...bot, FAKE_FAIL: 'ps image builder' })
  assert.equal(failing.status, 1)
  assert.match(failing.stderr, /::warning::Docker clean-up after this bot-branch job: cannot list the containers/)
  assert.match(failing.stderr, /cannot remove the unused images/)
  assert.match(failing.stderr, /cannot remove the build cache/)
  assert.ok(
    failing.calls.some((call) => call.endsWith(' volume prune --all --force')),
    'the other steps still run',
  )
  assert.ok(!failing.calls.some((call) => call.includes(' rm ')))
  const inspectFails = run({ ...bot, FAKE_FAIL: 'inspect rm volume network' })
  assert.equal(inspectFails.status, 1)
  assert.match(inspectFails.stderr, /cannot inspect container old/)
  assert.doesNotMatch(inspectFails.stderr, /cannot remove the job's containers/)
  assert.match(inspectFails.stderr, /cannot remove the unused volumes/)
  assert.match(inspectFails.stderr, /cannot remove the unused networks/)
})
