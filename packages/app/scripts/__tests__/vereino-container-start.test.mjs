// Unit tests for starting a container on a shared rootless Docker daemon (#1351).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  CI_SLOT_LABEL,
  ciSlotLabels,
  DEFAULT_RETRY_DELAY_MS,
  DEFAULT_START_ATTEMPTS,
  isPortBindError,
  startWithPortRetry,
} from '../vereino-container-start.mjs'

// The message of run 48168951474 (shard 1/9) on a self-hosted slot.
const ROOTLESS_ERROR =
  '(HTTP code 500) server error - failed to set up container networking: driver failed programming external ' +
  'connectivity on endpoint silly_pascal (7aded9e8): error while calling RootlessKit PortManager.AddPort(): ' +
  'listen tcp4 0.0.0.0:32796: bind: address already in use'

test('isPortBindError recognises a taken host port and nothing else', () => {
  assert.equal(isPortBindError(new Error(ROOTLESS_ERROR)), true)
  assert.equal(isPortBindError(new Error('Bind for 0.0.0.0:5432 failed: port is already allocated')), true)
  assert.equal(isPortBindError('listen tcp 0.0.0.0:1: bind: address already in use'), true)
  assert.equal(isPortBindError(new Error('error while calling RootlessKit PortManager.AddPort(): timeout')), true)
  assert.equal(isPortBindError(new Error('No such image: pg:test')), false)
  assert.equal(isPortBindError(new Error('failed to set up container networking: network not found')), false)
  assert.equal(isPortBindError(undefined), false)
  assert.equal(isPortBindError(null), false)
})

test('startWithPortRetry returns the first successful start without waiting', async () => {
  const waits = []
  const started = await startWithPortRetry(async () => 'container', { sleep: async (ms) => waits.push(ms) })
  assert.equal(started, 'container')
  assert.deepEqual(waits, [])
})

test('startWithPortRetry starts again after a taken host port, waiting longer each time', async () => {
  const waits = []
  const logs = []
  let calls = 0
  const started = await startWithPortRetry(
    async () => {
      calls += 1
      if (calls < 3) throw new Error(ROOTLESS_ERROR)
      return 'container'
    },
    { sleep: async (ms) => waits.push(ms), log: (line) => logs.push(line), label: 'PostgreSQL', delayMs: 10 },
  )
  assert.equal(started, 'container')
  assert.equal(calls, 3)
  assert.deepEqual(waits, [10, 20])
  assert.deepEqual(logs, [
    '[ephemeral] PostgreSQL: host port taken, starting it again (attempt 2 of 5)',
    '[ephemeral] PostgreSQL: host port taken, starting it again (attempt 3 of 5)',
  ])
})

test('startWithPortRetry gives up after the last attempt with the last error', async () => {
  let calls = 0
  await assert.rejects(
    startWithPortRetry(
      async () => {
        calls += 1
        throw new Error(`${ROOTLESS_ERROR} #${String(calls)}`)
      },
      { attempts: 3, sleep: async () => {}, log: () => {} },
    ),
    /address already in use #3/,
  )
  assert.equal(calls, 3)
})

test('startWithPortRetry surfaces any other failure at once', async () => {
  let calls = 0
  await assert.rejects(
    startWithPortRetry(
      async () => {
        calls += 1
        throw new Error('No such image: pg:test')
      },
      { sleep: async () => assert.fail('no wait'), log: () => assert.fail('no log') },
    ),
    /No such image/,
  )
  assert.equal(calls, 1)
})

test('startWithPortRetry defaults: five attempts, a real wait, a warning on stderr', async (context) => {
  assert.equal(DEFAULT_START_ATTEMPTS, 5)
  assert.equal(DEFAULT_RETRY_DELAY_MS, 500)
  const warn = context.mock.method(console, 'warn', () => {})
  let calls = 0
  const started = await startWithPortRetry(async () => {
    calls += 1
    if (calls === 1) throw new Error(ROOTLESS_ERROR)
    return 'container'
  })
  assert.equal(started, 'container')
  assert.equal(warn.mock.callCount(), 1)
  assert.match(warn.mock.calls[0].arguments[0], /^\[ephemeral\] container: host port taken/)
})

test('ciSlotLabels marks a container with the CI slot of the job, and with nothing outside a slot (#1593)', () => {
  assert.equal(CI_SLOT_LABEL, 'ci-runner.slot')
  assert.deepEqual(ciSlotLabels({ CI_RUNNER_SLOT: '12' }), { 'ci-runner.slot': '12' })
  assert.deepEqual(ciSlotLabels({}), {})
  assert.deepEqual(ciSlotLabels({ CI_RUNNER_SLOT: '0' }), {})
  assert.deepEqual(ciSlotLabels({ CI_RUNNER_SLOT: '1 x' }), {})
  const saved = process.env.CI_RUNNER_SLOT
  process.env.CI_RUNNER_SLOT = '4'
  try {
    assert.deepEqual(ciSlotLabels(), { 'ci-runner.slot': '4' })
  } finally {
    if (saved === undefined) delete process.env.CI_RUNNER_SLOT
    else process.env.CI_RUNNER_SLOT = saved
  }
})
