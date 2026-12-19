// Unit tests for the canonical gate runner (engineering standards S2.1).
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { test } from 'node:test'
import {
  DEFAULT_STEP_TIMEOUT_MINUTES,
  STEPS,
  TIMED_OUT_STATUS,
  killTree,
  parseArgs,
  runYarn,
  stepArgs,
  stepTimeoutMinutes,
  verify,
} from '../../../../scripts/verify.mjs'

function fakeClock() {
  let now = 0
  return () => {
    now += 1500
    return now
  }
}

const passed = { status: 0, timedOut: false }

test('the gate runs generate first and build last', () => {
  assert.equal(STEPS[0].name, 'generate')
  assert.equal(STEPS.at(-1).name, 'build')
  assert.deepEqual(STEPS.find((step) => step.name === 'i18n:check-hardcoded').args, [
    'i18n:check-hardcoded',
    '--strict',
  ])
})

test('parseArgs reads --from and --list and rejects unknown steps', () => {
  assert.deepEqual(parseArgs([]), { from: undefined, list: false, overlay: false })
  assert.deepEqual(parseArgs(['--from', 'lint', '--list']), { from: 'lint', list: true, overlay: false })
  assert.deepEqual(parseArgs(['--overlay']), { from: undefined, list: false, overlay: true })
  assert.throws(() => parseArgs(['--from', 'nope']), /unknown step for --from: nope/)
  assert.throws(() => parseArgs(['--from']), /unknown step for --from: undefined/)
})

test('stepArgs adds --overlay to forbidden-packages:check and entity-tables:check in the overlay shape only', () => {
  const forbidden = STEPS.find((step) => step.name === 'forbidden-packages:check')
  assert.deepEqual(stepArgs(forbidden), ['forbidden-packages:check'])
  assert.deepEqual(stepArgs(forbidden, { overlay: true }), ['forbidden-packages:check', '--overlay'])
  const lint = STEPS.find((step) => step.name === 'lint')
  assert.equal(stepArgs(lint, { overlay: true }), lint.args)
  assert.deepEqual(
    STEPS.filter((step) => step.overlayArgs).map((step) => step.name),
    ['entity-tables:check', 'forbidden-packages:check'],
  )
})

test('entity-tables:check runs right after typecheck, with --overlay in the overlay shape (#1754)', () => {
  const index = STEPS.findIndex((step) => step.name === 'entity-tables:check')
  assert.equal(STEPS[index - 1].name, 'typecheck')
  assert.deepEqual(stepArgs(STEPS[index]), ['entity-tables:check'])
  assert.deepEqual(stepArgs(STEPS[index], { overlay: true }), ['entity-tables:check', '--overlay'])
})

test('--overlay lists and runs forbidden-packages:check with --overlay', async () => {
  const lines = []
  await verify({ argv: ['--list', '--overlay'], run: () => passed, log: (line) => lines.push(line) })
  assert.ok(lines.includes('forbidden-packages:check: yarn forbidden-packages:check --overlay'))
  const ran = []
  const code = await verify({
    argv: ['--overlay', '--from', 'forbidden-packages:check'],
    run: (args) => (ran.push(args), passed),
    log: () => {},
    now: fakeClock(),
    env: {},
  })
  assert.equal(code, 0)
  assert.deepEqual(ran[0], ['forbidden-packages:check', '--overlay'])
})

test('stepTimeoutMinutes defaults to 10 min, reads the override and rejects nonsense', () => {
  assert.equal(DEFAULT_STEP_TIMEOUT_MINUTES, 10)
  assert.equal(stepTimeoutMinutes({}), 10)
  assert.equal(stepTimeoutMinutes({ VERIFY_STEP_TIMEOUT_MINUTES: '' }), 10)
  assert.equal(stepTimeoutMinutes({ VERIFY_STEP_TIMEOUT_MINUTES: '25' }), 25)
  assert.equal(stepTimeoutMinutes({ VERIFY_STEP_TIMEOUT_MINUTES: '0' }), 0)
  assert.throws(() => stepTimeoutMinutes({ VERIFY_STEP_TIMEOUT_MINUTES: 'soon' }), /must be a number.*got: soon/)
  assert.throws(() => stepTimeoutMinutes({ VERIFY_STEP_TIMEOUT_MINUTES: '-1' }), /got: -1/)
  assert.equal(typeof stepTimeoutMinutes(), 'number')
})

test('--list prints every step without running anything', async () => {
  const lines = []
  const ran = []
  assert.equal(await verify({ argv: ['--list'], run: (args) => ran.push(args), log: (line) => lines.push(line) }), 0)
  assert.equal(ran.length, 0)
  assert.equal(lines.length, STEPS.length)
  assert.equal(lines[0], 'generate: yarn generate')
})

test('all steps pass in order with the step limit and the summary reports durations', async () => {
  const lines = []
  const ran = []
  const code = await verify({
    argv: [],
    run: (args, options) => (ran.push([args[0], options.timeoutMs]), passed),
    log: (line) => lines.push(line),
    now: fakeClock(),
    env: { VERIFY_STEP_TIMEOUT_MINUTES: '2' },
  })
  assert.equal(code, 0)
  assert.deepEqual(
    ran,
    STEPS.map((step) => [step.args[0], 120_000]),
  )
  assert.ok(lines.includes('  pass  build                    2s'))
  assert.equal(lines.at(-1), `[verify] all ${String(STEPS.length)} step(s) passed`)
})

test('the first failing step stops the gate and its exit code is returned', async () => {
  const lines = []
  const ran = []
  const run = (args) => {
    ran.push(args[0])
    return args[0] === 'lint' ? { status: 2, timedOut: false } : passed
  }
  const code = await verify({
    argv: ['--from', 'typecheck:qa'],
    run,
    log: (line) => lines.push(line),
    now: fakeClock(),
    env: {},
  })
  assert.equal(code, 2)
  assert.deepEqual(ran, ['typecheck:qa', 'lint'])
  assert.ok(lines.includes('  FAIL  lint                     2s'))
  assert.equal(lines.at(-1), '[verify] failed at lint; fix it and resume with: yarn verify --from lint')
})

test('a step stopped at its limit fails the gate with the step name and the limit', async () => {
  const lines = []
  const run = (args) => (args[0] === 'test' ? { status: TIMED_OUT_STATUS, timedOut: true } : passed)
  const code = await verify({
    argv: ['--from', 'test'],
    run,
    log: (line) => lines.push(line),
    now: fakeClock(),
    env: {},
  })
  assert.equal(code, 124)
  assert.ok(lines.includes('[verify] test exceeded the step limit of 10 min and was stopped'))
  assert.ok(lines.includes('  TIME  test                     2s'))
  assert.equal(
    lines.at(-1),
    '[verify] failed at test (exceeded the step limit of 10 min); fix it and resume with: yarn verify --from test',
  )
})

test('verify falls back to the console, the real clock and the process environment', async () => {
  const original = console.log
  const lines = []
  console.log = (line) => lines.push(line)
  try {
    assert.equal(await verify({ argv: ['--from', 'build'], run: () => passed }), 0)
  } finally {
    console.log = original
  }
  assert.ok(lines.some((line) => line.startsWith('  pass  build')))
})

test('runYarn resolves the exit status of yarn', async () => {
  assert.deepEqual(await runYarn(['--version']), { status: 0, timedOut: false })
})

test('runYarn stops a real step at its limit together with its children', async () => {
  const started = Date.now()
  const result = await runYarn(['node', '-e', 'setInterval(() => {}, 1000)'], { timeoutMs: 1500 })
  assert.deepEqual(result, { status: TIMED_OUT_STATUS, timedOut: true })
  assert.ok(Date.now() - started < 20_000)
})

function fakeChild(pid = 4242) {
  const child = new EventEmitter()
  child.pid = pid
  return child
}

function fakeTimers() {
  const timers = { pending: [], cleared: [] }
  timers.setTimer = (callback, ms) => {
    const handle = { callback, ms }
    timers.pending.push(handle)
    return handle
  }
  timers.clearTimer = (handle) => timers.cleared.push(handle)
  return timers
}

test('runYarn on POSIX runs the step in its own group, forwards Ctrl+C and kills the group at the limit', async () => {
  const child = fakeChild()
  const spawned = []
  const killed = []
  const signals = new EventEmitter()
  const timers = fakeTimers()
  const promise = runYarn(['test'], {
    timeoutMs: 5000,
    platform: 'linux',
    spawnImpl: (command, args, options) => (spawned.push({ command, args, options }), child),
    killTreeImpl: (pid, signal) => killed.push([pid, signal]),
    signals,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  })
  assert.deepEqual(spawned, [
    { command: 'yarn', args: ['test'], options: { stdio: 'inherit', shell: false, detached: true } },
  ])
  assert.equal(timers.pending[0].ms, 5000)
  signals.emit('SIGINT', 'SIGINT')
  timers.pending[0].callback()
  child.emit('close', null)
  child.emit('close', 0)
  assert.deepEqual(await promise, { status: TIMED_OUT_STATUS, timedOut: true })
  assert.deepEqual(killed, [
    [4242, 'SIGINT'],
    [4242, 'SIGKILL'],
  ])
  assert.deepEqual(timers.cleared, [timers.pending[0]])
  assert.equal(signals.listenerCount('SIGINT'), 0)
  assert.equal(signals.listenerCount('SIGTERM'), 0)
})

test('runYarn on Windows uses the shell, forwards no signal and treats a signal death or spawn error as failure', async () => {
  const signals = new EventEmitter()
  const options = []
  const run = (child) =>
    runYarn(['build'], {
      platform: 'win32',
      spawnImpl: (command, args, spawnOptions) => (options.push(spawnOptions), child),
      signals,
    })
  const killedBySignal = fakeChild()
  const first = run(killedBySignal)
  assert.equal(signals.listenerCount('SIGINT'), 0)
  killedBySignal.emit('close', null)
  assert.deepEqual(await first, { status: 1, timedOut: false })
  const missing = fakeChild()
  const second = run(missing)
  missing.emit('error', new Error('spawn yarn ENOENT'))
  assert.deepEqual(await second, { status: 1, timedOut: false })
  assert.deepEqual(options[0], { stdio: 'inherit', shell: true, detached: false })
})

test('killTree signals the POSIX process group and ignores a group that is gone', () => {
  const calls = []
  killTree(77, 'SIGKILL', { platform: 'linux', kill: (pid, signal) => calls.push([pid, signal]) })
  assert.deepEqual(calls, [[-77, 'SIGKILL']])
  killTree(77, 'SIGTERM', {
    platform: 'darwin',
    kill: () => {
      throw Object.assign(new Error('kill ESRCH'), { code: 'ESRCH' })
    },
  })
})

test('killTree ends the whole tree with taskkill on Windows', () => {
  const calls = []
  killTree(91, 'SIGKILL', {
    platform: 'win32',
    spawnSyncImpl: (command, args, options) => calls.push({ command, args, options }),
  })
  assert.deepEqual(calls, [{ command: 'taskkill', args: ['/pid', '91', '/T', '/F'], options: { stdio: 'ignore' } }])
})

test('killTree defaults to the current platform', () => {
  killTree(2 ** 22 + 12345, 'SIGTERM')
})
