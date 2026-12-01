// Tests for the RSS guard of test processes (#977): the threshold logic runs with the interval, the memory reading
// and `process.exit` injected, so no test needs real memory pressure.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import {
  CHECK_INTERVAL_MS,
  DEFAULT_RSS_LIMIT_MB,
  installNodeTestRssGuard,
  installRssGuard,
  overLimit,
  rssGuardMessage,
  rssLimitBytes,
  startRssGuard,
} from '../../../../scripts/test-rss-guard.mjs'
import { REPO_ROOT } from '../vereino-paths.mjs'

const MIB = 1024 * 1024

function fakeTimers() {
  const timers = { started: [], cleared: [], unrefs: 0 }
  timers.setInterval = (fn, ms) => {
    const timer = { fn, ms, unref: () => (timers.unrefs += 1) }
    timers.started.push(timer)
    return timer
  }
  timers.clearInterval = (timer) => timers.cleared.push(timer)
  return timers
}

function fakeProcess({ env = {}, rss = 0, argv = ['node', '/repo/a.test.mjs'] } = {}) {
  const proc = { env, argv, pid: 42, rss, written: [], exits: [] }
  proc.memoryUsage = () => ({ rss: proc.rss })
  proc.stderr = { write: (text) => proc.written.push(text) }
  proc.exit = (code) => proc.exits.push(code)
  return proc
}

test('the limit comes from TEST_RSS_LIMIT_MB, defaults when unset and 0 turns the guard off', () => {
  assert.equal(rssLimitBytes({}), DEFAULT_RSS_LIMIT_MB * MIB)
  assert.equal(rssLimitBytes({ TEST_RSS_LIMIT_MB: '  ' }), DEFAULT_RSS_LIMIT_MB * MIB)
  assert.equal(rssLimitBytes({ TEST_RSS_LIMIT_MB: '512' }), 512 * MIB)
  assert.equal(rssLimitBytes({ TEST_RSS_LIMIT_MB: '0.5' }), MIB / 2)
  assert.equal(rssLimitBytes({ TEST_RSS_LIMIT_MB: '0' }), 0)
  assert.throws(() => rssLimitBytes({ TEST_RSS_LIMIT_MB: 'lots' }), /TEST_RSS_LIMIT_MB must be a number of MiB.*"lots"/)
  assert.throws(() => rssLimitBytes({ TEST_RSS_LIMIT_MB: '-1' }), /TEST_RSS_LIMIT_MB/)
})

test('the default limit stays below the server watchdog of 8 GiB per process', () => {
  assert.ok(DEFAULT_RSS_LIMIT_MB < 8192)
  assert.equal(CHECK_INTERVAL_MS, 1000)
})

test('only memory above a positive limit is over it', () => {
  assert.equal(overLimit(2 * MIB, MIB), true)
  assert.equal(overLimit(MIB, MIB), false)
  assert.equal(overLimit(10 * MIB, 0), false)
})

test('the message names the process, the memory, the limit, the file and the test', () => {
  const text = rssGuardMessage({ pid: 7, rss: 3000 * MIB, limitBytes: 2048 * MIB, file: '/a.test.ts', test: 'a b' })
  assert.match(text, /process 7 uses 3000 MiB of memory \(RSS\), above the limit of 2048 MiB \(TEST_RSS_LIMIT_MB\)/)
  assert.match(text, /file: \/a\.test\.ts\n/)
  assert.match(text, /test: a b\n$/)
  const unknown = rssGuardMessage({ pid: 7, rss: 1, limitBytes: 1 })
  assert.match(unknown, /file: unknown\n/)
  assert.match(unknown, /test: none running \(between tests\)\n$/)
})

test('the guard checks on an unref-ed interval, stops the process above the limit and can be stopped', () => {
  const timers = fakeTimers()
  const written = []
  const exits = []
  let rss = MIB
  const guard = startRssGuard({
    limitBytes: 2 * MIB,
    pid: 9,
    readRss: () => rss,
    running: () => ({ file: '/f.test.ts', test: 'leaks' }),
    write: (text) => written.push(text),
    exit: (code) => exits.push(code),
    setInterval: timers.setInterval,
    clearInterval: timers.clearInterval,
  })
  assert.equal(timers.started.length, 1)
  assert.equal(timers.started[0].ms, CHECK_INTERVAL_MS)
  assert.equal(timers.unrefs, 1)

  assert.equal(timers.started[0].fn(), false)
  assert.deepEqual(exits, [])
  rss = 3 * MIB
  assert.equal(guard.check(), true)
  assert.deepEqual(exits, [1])
  assert.match(written.join(''), /process 9 uses 3 MiB.*\n.*file: \/f\.test\.ts\n.*test: leaks/)

  guard.stop()
  assert.deepEqual(timers.cleared, [timers.started[0]])
})

test('a guard with the limit 0 starts no interval and never stops the process', () => {
  const timers = fakeTimers()
  const guard = startRssGuard({
    limitBytes: 0,
    readRss: () => Number.MAX_SAFE_INTEGER,
    running: () => ({}),
    write: () => assert.fail('no message'),
    exit: () => assert.fail('no exit'),
    setInterval: timers.setInterval,
    clearInterval: timers.clearInterval,
    intervalMs: 5,
  })
  assert.equal(guard.check(), false)
  guard.stop()
  assert.equal(timers.started.length, 0)
})

test('installRssGuard reads the memory, writes and exits through the process it is given', () => {
  const timers = fakeTimers()
  const proc = fakeProcess({ env: { TEST_RSS_LIMIT_MB: '1' }, rss: 2 * MIB })
  const guard = installRssGuard({ proc, timers, running: () => ({ file: 'f', test: 't' }) })
  assert.equal(guard.check(), true)
  assert.deepEqual(proc.exits, [1])
  assert.match(proc.written.join(''), /process 42 uses 2 MiB/)
  guard.stop()
})

test('installRssGuard runs on the real process and timers by default', () => {
  const guard = installRssGuard({ running: () => ({}) })
  // The default limit is far above this test process.
  assert.equal(guard.check(), false)
  guard.stop()
})

test('in a node --test child the guard names the test file and the running test', async () => {
  const hooks = {}
  const proc = fakeProcess({ env: { NODE_TEST_CONTEXT: 'child-v8', TEST_RSS_LIMIT_MB: '1' } })
  const guard = await installNodeTestRssGuard({
    proc,
    loadNodeTest: async () => ({ beforeEach: (fn) => (hooks.before = fn), afterEach: (fn) => (hooks.after = fn) }),
  })
  hooks.before({ fullName: 'suite > leaks' })
  proc.rss = 2 * MIB
  guard.check()
  assert.match(proc.written.join(''), /file: \/repo\/a\.test\.mjs\n.*test: suite > leaks/)
  hooks.after()
  guard.check()
  assert.match(proc.written[1], /test: none running/)
  guard.stop()
})

test('in the node --test runner process the guard registers no hooks and names the runner', async () => {
  const proc = fakeProcess({ env: { TEST_RSS_LIMIT_MB: '1' }, rss: 2 * MIB })
  const guard = await installNodeTestRssGuard({ proc, loadNodeTest: () => assert.fail('no node:test hooks') })
  guard.check()
  assert.match(proc.written.join(''), /file: node --test runner\n/)
  guard.stop()
})

test('installNodeTestRssGuard defaults to the real process and node:test', async () => {
  // This file runs in a `node --test` child, so the real hooks are registered on its root test.
  const guard = await installNodeTestRssGuard()
  assert.equal(guard.check(), false)
  guard.stop()
})

test('the preload installs the guard when imported', async () => {
  await import('../../../../scripts/test-rss-guard-preload.mjs')
})

test('every node --test unit suite preloads the guard and jest loads it in its setup file', () => {
  const scripts = (pkg) =>
    JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'packages', pkg, 'package.json'), 'utf8')).scripts
  const preload = '--import ../../scripts/test-rss-guard-preload.mjs'
  for (const [pkg, name] of [
    ['core', 'test'],
    ['db', 'test'],
    ['ui', 'test'],
    ['app', 'test:scripts'],
  ]) {
    assert.ok(scripts(pkg)[name].includes(preload), `${pkg} ${name} does not preload the RSS guard`)
  }
  const setup = fs.readFileSync(path.join(REPO_ROOT, 'packages', 'app', 'jest.setup.ts'), 'utf8')
  assert.match(setup, /installRssGuard\(/)
})
