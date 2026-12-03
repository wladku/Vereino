// Unit tests of the host check of a host of Vereino's own (VPS spec REQ-H10, DD-H16, BR-H5; D-047 point 7; issue
// #956). `/proc`, `statfs`, the state file and the heartbeat are fixtures: each threshold must raise its alert and ping
// `/fail`, digest-only items must never ping `/fail`, and a healthy reading pings only the heartbeat.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import {
  DEFAULTS,
  HEARTBEAT_VARIABLE,
  TLS_LIMITED_ALERT_COUNT,
  TLS_LIMITED_TOKEN,
  TLS_LOG_FILE,
  TLS_LOG_UNREADABLE,
  VAULT_STATUS_FILE,
  WINDOW_HOURS,
  addReading,
  countTlsLimited,
  parseVaultStatus,
  diskPercent,
  emptyState,
  evaluate,
  main,
  memoryPercent,
  parseMeminfo,
  parseOomKills,
  readState,
  swapUsedMb,
  validState,
  writeState,
} from '../../../../scripts/vps-host-check.mjs'

const HOUR = 60 * 60 * 1000
const NOW = new Date('2026-11-30T12:07:00Z')
const URL = 'https://hc-ping.example/host-check-uuid'

// `/proc/meminfo` with `usedPercent` of 8 GB in use and `swapMb` of swap in use.
function meminfo({ usedPercent = 40, swapMb = 0 } = {}) {
  const total = 8 * 1024 * 1024
  return [
    `MemTotal:       ${String(total)} kB`,
    'MemFree:          123456 kB',
    `MemAvailable:   ${String(Math.round(total * (1 - usedPercent / 100)))} kB`,
    'SwapTotal:       2097152 kB',
    `SwapFree:       ${String(2097152 - swapMb * 1024)} kB`,
    '',
  ].join('\n')
}

const vmstat = (kills = 0) => `nr_free_pages 1\noom_kill ${String(kills)}\npgfault 9\n`

// `statfs` output of a disk `percent` full (df's view: used / (used + available)).
const disk = (percent) => ({ bsize: 4096, blocks: 1200, bfree: 1000 - percent * 10 + 200, bavail: 1000 - percent * 10 })

// Memory buckets covering the whole window at `percent`.
function fullWeek(percent) {
  return Array.from({ length: WINDOW_HOURS }, (_, index) => [
    new Date(NOW.getTime() - (WINDOW_HOURS - 1 - index) * HOUR).toISOString().slice(0, 13),
    percent * 12,
    12,
  ]).slice(0, -1)
}

// A fake `tls-limited.log` as `vereino-deploy` writes it: one line per refusal of the TLS gate, `minutesAgo` before NOW,
// with Docker's RFC 3339 nanosecond time and the app's pino JSON line.
const tlsLine = (minutesAgo) =>
  `${new Date(NOW.getTime() - minutesAgo * 60 * 1000).toISOString().replace('Z', '123456Z')} {"level":40,"time":1,` +
  `"module":"club_core","component":"tls-ask","signal":"${TLS_LIMITED_TOKEN}","window":"hour","msg":"A new host was ` +
  `refused a certificate over the issuance limit"}`
const tlsLog = (...minutesAgo) => `${minutesAgo.map(tlsLine).join('\n')}\n`

// Runs `main` against fixtures; returns the exit code, the JSON lines, the pings and the written state.
async function run({
  mem = meminfo(),
  vm = vmstat(),
  stat = disk(40),
  state,
  tls,
  vault,
  env = {},
  ping = () => new Response('OK'),
  writeFile,
  rename,
  readFile,
} = {}) {
  const files = {
    [path.join(DEFAULTS.procDir, 'meminfo')]: mem,
    [path.join(DEFAULTS.procDir, 'vmstat')]: vm,
  }
  if (state !== undefined) files[path.join(DEFAULTS.stateDir, 'state.json')] = state
  if (tls !== undefined) files[path.join(DEFAULTS.stateDir, TLS_LOG_FILE)] = tls
  if (vault !== undefined) files[path.join(DEFAULTS.stateDir, VAULT_STATUS_FILE)] = vault
  const written = {}
  const lines = []
  const pings = []
  const code = await main({
    env: { [HEARTBEAT_VARIABLE]: URL, ...env },
    now: () => NOW,
    stdout: (text) => lines.push(JSON.parse(text)),
    readFile:
      readFile ??
      ((file) => {
        if (files[file] === undefined) throw Object.assign(new Error('missing'), { code: 'ENOENT' })
        if (files[file] instanceof Error) throw files[file]
        return files[file]
      }),
    statfs: (target) => {
      assert.equal(target, DEFAULTS.diskPath)
      if (stat instanceof Error) throw stat
      return stat
    },
    writeFile: writeFile ?? ((file, text) => (written[file] = text)),
    rename:
      rename ??
      ((from, to) => {
        written[to] = written[from]
        delete written[from]
      }),
    fetchImpl: async (url) => {
      pings.push(url)
      return ping(url)
    },
  })
  const saved = written[path.join(DEFAULTS.stateDir, 'state.json')]
  return { code, lines, pings, state: saved ? JSON.parse(saved) : undefined }
}

const signals = (lines) => lines.map((line) => line.signal)

// --- readings -------------------------------------------------------------------------------------------------

test('parseMeminfo reads kB values and is null without MemTotal or MemAvailable', () => {
  assert.deepEqual(parseMeminfo(meminfo({ usedPercent: 50, swapMb: 100 })), {
    totalKb: 8388608,
    availableKb: 4194304,
    swapTotalKb: 2097152,
    swapFreeKb: 2097152 - 102400,
  })
  assert.deepEqual(parseMeminfo('MemTotal: 100 kB\nMemAvailable: 50 kB\n'), {
    totalKb: 100,
    availableKb: 50,
    swapTotalKb: 0,
    swapFreeKb: 0,
  })
  assert.equal(parseMeminfo('MemTotal: 100 kB\n'), null)
  assert.equal(parseMeminfo('MemAvailable: 100 kB\n'), null)
})

test('parseOomKills reads the oom_kill counter or null', () => {
  assert.equal(parseOomKills(vmstat(3)), 3)
  assert.equal(parseOomKills('pgfault 1\n'), null)
})

test('diskPercent, memoryPercent and swapUsedMb compute what df and free show', () => {
  assert.equal(diskPercent(disk(71)), 71)
  assert.equal(diskPercent({ blocks: 3, bfree: 2, bavail: 1 }), 50)
  assert.equal(diskPercent({ blocks: 0, bfree: 0, bavail: 0 }), 0)
  assert.equal(memoryPercent({ totalKb: 3, availableKb: 2 }), 33.3)
  assert.equal(swapUsedMb({ swapTotalKb: 2048, swapFreeKb: 512 }), 2)
})

// --- state ----------------------------------------------------------------------------------------------------

test('validState accepts only the shape the check writes', () => {
  assert.ok(validState(emptyState()))
  assert.ok(validState({ version: 1, hours: [['2026-11-30T11', 40, 1]], oomKills: 2 }))
  assert.ok(validState({ version: 1, hours: [], oomKills: null, tlsCountedUntil: NOW.toISOString() }))
  for (const bad of [
    null,
    { version: 2, hours: [], oomKills: null },
    { version: 1, hours: {}, oomKills: null },
    { version: 1, hours: [], oomKills: 1.5 },
    { version: 1, hours: [['2026-11-30T11', 'x', 1]], oomKills: null },
    { version: 1, hours: [[1, 40, 1]], oomKills: null },
    { version: 1, hours: [['2026-11-30T11', 40, 1.5]], oomKills: null },
    { version: 1, hours: ['x'], oomKills: null },
    { version: 1, hours: [], oomKills: null, tlsCountedUntil: 'yesterday' },
    { version: 1, hours: [], oomKills: null, tlsCountedUntil: 1 },
  ]) {
    assert.equal(validState(bad), null, JSON.stringify(bad))
  }
})

test('addReading keeps hourly buckets of the last 7 days and averages them only once the week is covered', () => {
  const first = addReading(emptyState(), { now: NOW, memory: 50, oomKills: 4 })
  assert.deepEqual(first.state, { version: 1, hours: [['2026-11-30T12', 50, 1]], oomKills: 4 })
  assert.equal(first.memoryWeekPercent, null)
  assert.equal(first.newOomKills, 0, 'the first run only records the counter')

  const same = addReading(first.state, { now: new Date(NOW.getTime() + 5 * 60 * 1000), memory: 70, oomKills: 4 })
  assert.deepEqual(same.state.hours, [['2026-11-30T12', 120, 2]])
  assert.deepEqual(first.state.hours, [['2026-11-30T12', 50, 1]], 'the input state is not changed')

  const stale = ['2026-11-23T12', 99 * 12, 12]
  const week = addReading(
    { version: 1, hours: [stale, ...fullWeek(80)], oomKills: 4 },
    { now: NOW, memory: 80, oomKills: 4 },
  )
  assert.equal(week.state.hours.length, WINDOW_HOURS)
  assert.ok(!week.state.hours.some(([key]) => key === stale[0]), 'a bucket older than 7 days is dropped')
  assert.equal(week.memoryWeekPercent, 80)
})

test('addReading counts new out-of-memory kills, also after a reboot reset the counter', () => {
  const state = { version: 1, hours: [], oomKills: 5 }
  assert.equal(addReading(state, { now: NOW, memory: 1, oomKills: 7 }).newOomKills, 2)
  assert.equal(addReading(state, { now: NOW, memory: 1, oomKills: 5 }).newOomKills, 0)
  assert.equal(addReading(state, { now: NOW, memory: 1, oomKills: 1 }).newOomKills, 1)
})

test('readState: missing is empty, unreadable or foreign is empty and reset', () => {
  const missing = Object.assign(new Error('no'), { code: 'ENOENT' })
  const denied = Object.assign(new Error('no'), { code: 'EACCES' })
  const reader = (value) => () => {
    if (value instanceof Error) throw value
    return value
  }
  assert.deepEqual(readState('s', { readFile: reader(missing) }), { state: emptyState(), reset: false })
  assert.deepEqual(readState('s', { readFile: reader(denied) }), { state: emptyState(), reset: true })
  assert.deepEqual(readState('s', { readFile: reader('{not json') }), { state: emptyState(), reset: true })
  assert.deepEqual(readState('s', { readFile: reader('{"version":9}') }), { state: emptyState(), reset: true })
  const kept = { version: 1, hours: [], oomKills: 1 }
  assert.deepEqual(readState('s', { readFile: reader(JSON.stringify(kept)) }), { state: kept, reset: false })
})

test('writeState writes a temporary file and renames it over the state, with the real file system by default', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'host-check-test-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'state.json')
  writeState(file, emptyState())
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), emptyState())
  assert.deepEqual(fs.readdirSync(dir), ['state.json'])
  assert.equal(fs.statSync(file).mode & 0o777, 0o600)
  assert.deepEqual(readState(file), { state: emptyState(), reset: false })
})

// --- thresholds -----------------------------------------------------------------------------------------------

test('evaluate raises each threshold of D-047 point 7 and nothing for a healthy reading', () => {
  const healthy = { disk: 70, memoryWeek: 75, newOomKills: 0, swapMb: 63, rebootRequired: false }
  assert.deepEqual(evaluate(healthy), [])
  assert.deepEqual(evaluate({ ...healthy, disk: 70.1 }), ['host.disk.high'])
  assert.deepEqual(evaluate({ ...healthy, disk: 85.1 }), ['host.disk.critical'])
  assert.deepEqual(evaluate({ ...healthy, memoryWeek: 75.1 }), ['host.memory.high'])
  assert.deepEqual(evaluate({ ...healthy, memoryWeek: null }), [])
  assert.deepEqual(evaluate({ ...healthy, newOomKills: 1 }), ['host.oom'])
  assert.deepEqual(evaluate({ ...healthy, tlsLimited: TLS_LIMITED_ALERT_COUNT - 1 }), [])
  assert.deepEqual(evaluate({ ...healthy, tlsLimited: TLS_LIMITED_ALERT_COUNT }), ['host.tls.limited'])
  assert.deepEqual(evaluate({ ...healthy, vault: { initialized: true, sealed: true } }), ['host.vault.sealed'])
  assert.deepEqual(evaluate({ ...healthy, vault: { initialized: true, sealed: false } }), [])
  assert.deepEqual(evaluate({ ...healthy, vault: { initialized: false, sealed: true } }), [])
  assert.deepEqual(evaluate({ ...healthy, vault: null }), [])
  assert.deepEqual(evaluate({ ...healthy, swapMb: 64 }), ['host.swap.used'])
  assert.deepEqual(evaluate({ ...healthy, rebootRequired: true }), ['host.reboot.required'])
})

// --- TLS gate refusals (#972) ----------------------------------------------------------------------------------

test('countTlsLimited counts token lines after the last run and up to now, skipping other and timeless lines', () => {
  const since = new Date(NOW.getTime() - 5 * 60 * 1000).toISOString()
  const text = [
    tlsLine(7),
    tlsLine(5),
    tlsLine(4),
    tlsLine(0),
    tlsLine(-1),
    `${new Date(NOW.getTime() - 60 * 1000).toISOString()} {"msg":"Dispatch sweep finished"}`,
    `not-a-time ${TLS_LIMITED_TOKEN}`,
    TLS_LIMITED_TOKEN,
    '',
  ].join('\n')
  assert.equal(countTlsLimited(text, { since, until: NOW }), 2, 'after the last run (exclusive), up to now (inclusive)')
  assert.equal(countTlsLimited(text, { since: null, until: NOW }), 4, 'a first run counts the whole file')
  assert.equal(countTlsLimited('', { since: null, until: NOW }), 0)
})

test('refusals of the TLS gate below the threshold are a field only; at the threshold they alert', async () => {
  const state = JSON.stringify({
    version: 1,
    hours: [],
    oomKills: 0,
    tlsCountedUntil: new Date(NOW.getTime() - 5 * 60 * 1000).toISOString(),
  })
  const few = await run({ state, tls: tlsLog(30, 3, 1) })
  assert.deepEqual(signals(few.lines), ['vereino.ops.host.ok'])
  assert.equal(few.lines[0].tlsLimited, 2, 'the refusal before the last run is not counted again')
  assert.deepEqual(few.pings, [URL])
  assert.equal(few.state.tlsCountedUntil, NOW.toISOString())

  const many = await run({
    state,
    tls: tlsLog(...Array.from({ length: TLS_LIMITED_ALERT_COUNT }, (_, index) => index)),
  })
  assert.deepEqual(signals(many.lines), ['vereino.ops.host.tls.limited'])
  assert.equal(many.lines[0].level, 'warn')
  assert.equal(many.lines[0].tlsLimited, TLS_LIMITED_ALERT_COUNT)
  assert.deepEqual(many.pings, [`${URL}/fail`])

  const first = await run({ tls: tlsLog(60, 1) })
  assert.equal(first.lines[0].tlsLimited, 2, 'a first run counts the whole file vereino-deploy wrote')
  assert.equal(first.state.tlsCountedUntil, NOW.toISOString())

  const next = await run({ state: JSON.stringify(many.state), tls: tlsLog(2, 1, 0) })
  assert.deepEqual(signals(next.lines), ['vereino.ops.host.ok'], 'the next run does not count them twice')
  assert.equal(next.lines[0].tlsLimited, 0)
})

test('without a log file nothing is counted and the last counted time is kept', async () => {
  const until = new Date(NOW.getTime() - 5 * 60 * 1000).toISOString()
  const kept = await run({ state: JSON.stringify({ version: 1, hours: [], oomKills: 0, tlsCountedUntil: until }) })
  assert.equal(kept.lines[0].tlsLimited, undefined)
  assert.equal(kept.state.tlsCountedUntil, until)
  const fresh = await run()
  assert.equal('tlsCountedUntil' in fresh.state, false)
})

test('a log file that says the app logs were unreadable, or cannot be read, fails the check', async () => {
  for (const tls of [`${TLS_LOG_UNREADABLE}\n`, new Error('EACCES')]) {
    const result = await run({ tls })
    assert.equal(result.code, 1)
    assert.deepEqual(signals(result.lines), ['vereino.ops.host.check.failed'])
    assert.equal(result.lines[0].reason, 'app-logs-unreadable')
    assert.deepEqual(result.pings, [`${URL}/fail`])
  }
})

// --- Vault seal state (DD-H19, #1089) ------------------------------------------------------------------------------

const vaultStatus = (initialized, sealed) => `${JSON.stringify({ initialized, sealed })}\n`

test('parseVaultStatus reads initialized and sealed and is null for anything else', () => {
  assert.deepEqual(parseVaultStatus(vaultStatus(true, true)), { initialized: true, sealed: true })
  assert.deepEqual(parseVaultStatus('{"initialized":false,"sealed":true,"extra":1}'), {
    initialized: false,
    sealed: true,
  })
  for (const text of [
    `${TLS_LOG_UNREADABLE}\n`,
    '',
    'not json',
    'null',
    '{"initialized":true}',
    '{"initialized":"true","sealed":true}',
  ]) {
    assert.equal(parseVaultStatus(text), null, text)
  }
})

test('an initialised, sealed Vault alerts with host.vault.sealed and pings /fail', async () => {
  const result = await run({ vault: vaultStatus(true, true) })
  assert.equal(result.code, 0)
  assert.deepEqual(signals(result.lines), ['vereino.ops.host.vault.sealed'])
  assert.equal(result.lines[0].level, 'error')
  assert.equal(result.lines[0].vaultSealed, true)
  assert.deepEqual(result.pings, [`${URL}/fail`])
})

test('an unsealed or not yet initialised Vault alerts nothing; a missing file alerts nothing either', async () => {
  const unsealed = await run({ vault: vaultStatus(true, false) })
  assert.deepEqual(signals(unsealed.lines), ['vereino.ops.host.ok'])
  assert.equal(unsealed.lines[0].vaultSealed, false)
  assert.deepEqual(unsealed.pings, [URL])
  const uninitialised = await run({ vault: vaultStatus(false, true) })
  assert.deepEqual(signals(uninitialised.lines), ['vereino.ops.host.ok'])
  assert.deepEqual(uninitialised.pings, [URL])
  const missing = await run()
  assert.deepEqual(signals(missing.lines), ['vereino.ops.host.ok'])
  assert.equal('vaultSealed' in missing.lines[0], false)
})

test('a Vault state that says unreadable, has another shape or cannot be read fails the check', async () => {
  for (const vault of [`${TLS_LOG_UNREADABLE}\n`, '{"sealed":true}', new Error('EACCES')]) {
    const result = await run({ vault })
    assert.equal(result.code, 1)
    assert.deepEqual(signals(result.lines), ['vereino.ops.host.check.failed'])
    assert.equal(result.lines[0].reason, 'vault-status-unreadable')
    assert.deepEqual(result.pings, [`${URL}/fail`])
  }
})

// --- main -----------------------------------------------------------------------------------------------------

test('a healthy host logs host.ok, pings only the heartbeat and saves its state', async () => {
  const result = await run()
  assert.equal(result.code, 0)
  assert.deepEqual(result.pings, [URL])
  assert.equal(result.lines.length, 1)
  const { time, ...line } = result.lines[0]
  assert.equal(time, NOW.getTime())
  assert.deepEqual(line, {
    level: 'info',
    name: 'ops',
    signal: 'vereino.ops.host.ok',
    msg: 'Host check passed',
    diskPercent: 40,
    memoryPercent: 40,
    swapUsedMb: 0,
    oomKills: 0,
  })
  assert.deepEqual(result.state, { version: 1, hours: [['2026-11-30T12', 40, 1]], oomKills: 0 })
})

test('disk above 70 % and above 85 % each alert and ping /fail', async () => {
  const high = await run({ stat: disk(72) })
  assert.deepEqual(signals(high.lines), ['vereino.ops.host.disk.high'])
  assert.equal(high.lines[0].diskPercent, 72)
  assert.deepEqual(high.pings, [`${URL}/fail`])
  const critical = await run({ stat: disk(90) })
  assert.deepEqual(signals(critical.lines), ['vereino.ops.host.disk.critical'])
  assert.equal(critical.lines[0].level, 'error')
  assert.deepEqual(critical.pings, [`${URL}/fail`])
})

test('a 7-day memory average above 75 % alerts; a high week not yet covered does not', async () => {
  const state = JSON.stringify({ version: 1, hours: fullWeek(80), oomKills: 0 })
  const week = await run({ mem: meminfo({ usedPercent: 80 }), state })
  assert.deepEqual(signals(week.lines), ['vereino.ops.host.memory.high'])
  assert.equal(week.lines[0].memoryWeekPercent, 80)
  assert.deepEqual(week.pings, [`${URL}/fail`])

  const young = JSON.stringify({ version: 1, hours: fullWeek(80).slice(24), oomKills: 0 })
  const notYet = await run({ mem: meminfo({ usedPercent: 80 }), state: young })
  assert.deepEqual(signals(notYet.lines), ['vereino.ops.host.ok'])
  assert.equal(notYet.lines[0].memoryWeekPercent, undefined)
})

test('a new out-of-memory kill alerts and pings /fail', async () => {
  const result = await run({ vm: vmstat(3), state: JSON.stringify({ version: 1, hours: [], oomKills: 2 }) })
  assert.deepEqual(signals(result.lines), ['vereino.ops.host.oom'])
  assert.equal(result.lines[0].oomKills, 1)
  assert.deepEqual(result.pings, [`${URL}/fail`])
  assert.equal(result.state.oomKills, 3)
})

test('swap in use and a pending reboot are digest lines that never ping /fail', async () => {
  const result = await run({ mem: meminfo({ swapMb: 300 }), env: { HOST_CHECK_REBOOT_REQUIRED: '1' } })
  assert.deepEqual(signals(result.lines), ['vereino.ops.host.swap.used', 'vereino.ops.host.reboot.required'])
  assert.equal(result.lines[0].swapUsedMb, 300)
  assert.deepEqual(result.pings, [URL])
})

test('alerts and digest items together ping /fail once', async () => {
  const result = await run({ stat: disk(75), env: { HOST_CHECK_REBOOT_REQUIRED: '1' } })
  assert.deepEqual(signals(result.lines), ['vereino.ops.host.disk.high', 'vereino.ops.host.reboot.required'])
  assert.deepEqual(result.pings, [`${URL}/fail`])
})

test('a damaged state file starts over and says so', async () => {
  const result = await run({ state: '{oops' })
  assert.equal(result.code, 0)
  assert.equal(result.lines[0].stateReset, true)
  assert.deepEqual(result.state.hours, [['2026-11-30T12', 40, 1]])
})

test('unreadable inputs are host.check.failed with exit 1 and a /fail ping', async () => {
  const cases = [
    [{ mem: new Error('EACCES') }, 'proc-unreadable'],
    [{ mem: 'garbage' }, 'meminfo-unparsed'],
    [{ vm: 'pgfault 1\n' }, 'vmstat-unparsed'],
    [{ stat: new Error('ENOENT') }, 'disk-unreadable'],
  ]
  for (const [setup, reason] of cases) {
    const result = await run(setup)
    assert.equal(result.code, 1, reason)
    assert.deepEqual(signals(result.lines), ['vereino.ops.host.check.failed'])
    assert.equal(result.lines[0].reason, reason)
    assert.deepEqual(result.pings, [`${URL}/fail`])
    assert.equal(result.state, undefined, 'no state is written')
  }
})

test('a state that cannot be written still reports the readings, then fails the check', async () => {
  const result = await run({
    stat: disk(80),
    writeFile: () => {
      throw new Error('EROFS')
    },
  })
  assert.equal(result.code, 1)
  assert.deepEqual(signals(result.lines), ['vereino.ops.host.disk.high', 'vereino.ops.host.check.failed'])
  assert.equal(result.lines[1].reason, 'state-unwritable')
  assert.deepEqual(result.pings, [`${URL}/fail`])
})

test('the settings come from the environment; without a heartbeat URL nothing is pinged', async () => {
  const seen = []
  const code = await main({
    env: {
      HOST_CHECK_PROC_DIR: '/host/proc',
      HOST_CHECK_DISK_PATH: '/host/root',
      HOST_CHECK_STATE_DIR: '/var/state',
    },
    stdout: () => {},
    readFile: (file) => {
      seen.push(file)
      if (file.endsWith('meminfo')) return meminfo()
      if (file.endsWith('vmstat')) return vmstat()
      throw Object.assign(new Error('missing'), { code: 'ENOENT' })
    },
    statfs: (target) => {
      seen.push(target)
      return disk(10)
    },
    writeFile: (file) => seen.push(file),
    rename: () => {},
    fetchImpl: async () => assert.fail('no heartbeat is configured'),
  })
  assert.equal(code, 0)
  assert.deepEqual(seen, [
    '/host/proc/meminfo',
    '/host/proc/vmstat',
    '/host/root',
    '/var/state/tls-limited.log',
    '/var/state/vault-status.json',
    '/var/state/state.json',
    '/var/state/state.json.tmp',
  ])
})

test('a refused heartbeat is logged by variable name only and does not change the exit code', async () => {
  const result = await run({ ping: () => new Response('no', { status: 500 }) })
  assert.equal(result.code, 0)
  assert.deepEqual(result.lines.at(-1), { level: 'warn', msg: 'host.heartbeat.failed', variable: HEARTBEAT_VARIABLE })
  assert.ok(!JSON.stringify(result.lines).includes('host-check-uuid'))
})
