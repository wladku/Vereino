// Host check of a host of Vereino's own (VPS spec `.ai/specs/2026-11-29-vereino-own-vps.md`, REQ-H10, DD-H16, BR-H5;
// D-047 point 7; issue #956; `docs/ops/monitoring.md` → *Host check*). The host has no Node, so `vereino-host-check.timer`
// runs this file every 5 minutes inside the release's backup image (`vereino-deploy host-check`, Compose job
// `host-check`). It reads:
//   - the disk of the Docker data root (where every volume lives, DD-H06), mounted read-only at HOST_CHECK_DISK_PATH;
//   - `/proc/meminfo` and `/proc/vmstat` (host-wide even inside a container: neither is namespaced);
//   - HOST_CHECK_REBOOT_REQUIRED=1, set by `vereino-deploy` when the host has `/run/reboot-required`;
//   - its state file `<HOST_CHECK_STATE_DIR>/state.json`: hourly memory averages of the last 7 days, the last
//     out-of-memory kill counter and the time of the last run whose app logs were counted;
//   - `<HOST_CHECK_STATE_DIR>/tls-limited.log`, written by `vereino-deploy` just before the run: the lines of the app
//     slots' logs of the last 70 minutes (`docker compose logs --timestamps`) that carry the TLS gate's token
//     `vereino.ops.tls.limited` (DD-H05, #972), or the single line `#unreadable` when the logs could not be read. A
//     missing file (a host script one release older) counts nothing;
//   - `<HOST_CHECK_STATE_DIR>/vault-status.json`, written by `vereino-deploy` just before the run: Vault's
//     `{"initialized":…,"sealed":…}` (DD-H19: no unseal shares on the host, so Vault starts sealed after every start;
//     #1089), or the single line `#unreadable` when Vault gave no readable answer. A missing file (a host script one
//     release older) alerts nothing.
// It writes one `vereino.ops.host.*` JSON line per signal (or one `vereino.ops.host.ok`) and pings
// VEREINO_OPS_HOST_HEARTBEAT_URL once per run: `<url>/fail` when an alert holds, `<url>` otherwise. Alerts (ping
// `/fail`): disk above 70 % (`host.disk.high`) or 85 % (`host.disk.critical`), a 7-day memory average above 75 %
// (`host.memory.high`, only once 7 days of readings exist), a new out-of-memory kill (`host.oom`), TLS_LIMITED_ALERT_COUNT
// or more refusals of the TLS gate since the last run (`host.tls.limited`), an initialised Vault that is sealed
// (`host.vault.sealed`), and a check that
// cannot read its inputs or keep its state (`host.check.failed`). Digest only (a log line, never `/fail`): swap in use
// (`host.swap.used`) and a pending reboot (`host.reboot.required`).
// Exit 0 when the check ran (alerts travel by the ping), 1 when it could not (`host.check.failed`).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { HEARTBEAT_URL_VARIABLES, OPS_EVENTS, formatOpsLine, pingHeartbeat } from '../packages/app/scripts/vereino-ops-signal.mjs'

export const HEARTBEAT_VARIABLE = HEARTBEAT_URL_VARIABLES.host
export const DISK_HIGH_PERCENT = 70
export const DISK_CRITICAL_PERCENT = 85
export const MEMORY_WEEK_PERCENT = 75
export const SWAP_DIGEST_MB = 64
export const WINDOW_HOURS = 7 * 24
/** Refusals of the TLS gate since the last run that alert; fewer travel as the `tlsLimited` field only (digest). */
export const TLS_LIMITED_ALERT_COUNT = 3
/** The app log token of a refused new host (`club_core/lib/tls-ask.ts` TLS_LIMITED_SIGNAL). */
export const TLS_LIMITED_TOKEN = 'vereino.ops.tls.limited'
/** The first line of `tls-limited.log` when `vereino-deploy` could not read the app logs. */
export const TLS_LOG_UNREADABLE = '#unreadable'
export const TLS_LOG_FILE = 'tls-limited.log'
/** Vault's seal state, written by `vereino-deploy host-check` (#1089). */
export const VAULT_STATUS_FILE = 'vault-status.json'
const HOUR_MS = 60 * 60 * 1000
export const DEFAULTS = { procDir: '/proc', diskPath: '/host/docker', stateDir: '/state' }

/** `/proc/meminfo` → kB values, or null when MemTotal or MemAvailable is missing. */
export function parseMeminfo(text) {
  const values = {}
  for (const line of text.split('\n')) {
    const match = /^(\w+):\s+(\d+)/.exec(line)
    if (match) values[match[1]] = Number(match[2])
  }
  if (!values.MemTotal || values.MemAvailable === undefined) return null
  return {
    totalKb: values.MemTotal,
    availableKb: values.MemAvailable,
    swapTotalKb: values.SwapTotal ?? 0,
    swapFreeKb: values.SwapFree ?? 0,
  }
}

/** The kernel's out-of-memory kill counter from `/proc/vmstat`, or null when the line is missing. */
export function parseOomKills(text) {
  const match = /^oom_kill (\d+)$/m.exec(text)
  return match ? Number(match[1]) : null
}

const oneDecimal = (value) => Math.round(value * 10) / 10

/** Used share of a filesystem as `df` shows it (reserved blocks excluded), from `fs.statfs` output. */
export function diskPercent({ blocks, bfree, bavail }) {
  const used = blocks - bfree
  return used + bavail === 0 ? 0 : oneDecimal((used / (used + bavail)) * 100)
}

/** Used memory (total minus available) in percent. */
export function memoryPercent({ totalKb, availableKb }) {
  return oneDecimal(((totalKb - availableKb) / totalKb) * 100)
}

/** Swap in use, in MB. */
export function swapUsedMb({ swapTotalKb, swapFreeKb }) {
  return Math.round((swapTotalKb - swapFreeKb) / 1024)
}

export function emptyState() {
  return { version: 1, hours: [], oomKills: null }
}

/**
 * A state object read from disk, or null when its shape is not the one this file writes. `tlsCountedUntil` is optional
 * (a state of a release before #972 has none, and that release drops it again when it writes).
 */
export function validState(value) {
  if (!value || value.version !== 1 || !Array.isArray(value.hours)) return null
  if (value.oomKills !== null && !Number.isInteger(value.oomKills)) return null
  const counted = value.tlsCountedUntil
  if (counted !== undefined && (typeof counted !== 'string' || Number.isNaN(Date.parse(counted)))) return null
  const hours = value.hours.every(
    (hour) => Array.isArray(hour) && typeof hour[0] === 'string' && Number.isFinite(hour[1]) && Number.isInteger(hour[2]),
  )
  return hours ? value : null
}

/**
 * Adds one reading to the state. Memory is kept as one `[hour, sum, count]` bucket per UTC hour for the last
 * WINDOW_HOURS; the week average counts only once the oldest bucket is WINDOW_HOURS - 1 hours old ("for a week").
 * Out-of-memory kills are the growth of the kernel counter since the last run; a smaller counter means the host
 * rebooted, so the whole counter is new; the first run only records it.
 */
export function addReading(state, { now, memory, oomKills }) {
  const hour = now.toISOString().slice(0, 13)
  const oldest = now.getTime() - WINDOW_HOURS * HOUR_MS
  const hours = state.hours
    .filter(([key]) => Date.parse(`${key}:00:00Z`) > oldest)
    .map(([key, sum, count]) => [key, sum, count])
  const current = hours.find(([key]) => key === hour)
  if (current) {
    current[1] += memory
    current[2] += 1
  } else {
    hours.push([hour, memory, 1])
  }
  hours.sort((a, b) => a[0].localeCompare(b[0]))
  const sum = hours.reduce((total, [, value]) => total + value, 0)
  const count = hours.reduce((total, [, , readings]) => total + readings, 0)
  const covered = Date.parse(`${hours[0][0]}:00:00Z`) <= now.getTime() - (WINDOW_HOURS - 1) * HOUR_MS
  let newOomKills = 0
  if (state.oomKills !== null) newOomKills = oomKills >= state.oomKills ? oomKills - state.oomKills : oomKills
  return {
    state: { version: 1, hours, oomKills },
    memoryWeekPercent: covered ? oneDecimal(sum / count) : null,
    newOomKills,
  }
}

/**
 * Counts the TLS gate's refusals in `tls-limited.log` after `since` (ISO time of the last counted run; null counts the
 * whole file, which `vereino-deploy` bounds to 70 minutes) and up to `until`. Each line starts with the RFC 3339 time
 * Docker adds (`--timestamps`); a line without the token or without a readable time is skipped.
 */
export function countTlsLimited(text, { since, until }) {
  const lines = text.split('\n')
  const after = since === null ? -Infinity : Date.parse(since)
  const end = until.getTime()
  let count = 0
  for (const line of lines) {
    if (!line.includes(TLS_LIMITED_TOKEN)) continue
    const at = Date.parse(line.slice(0, line.indexOf(' ')))
    if (at > after && at <= end) count += 1
  }
  return count
}

/**
 * Vault's seal state from `vault-status.json`: `{ initialized, sealed }` with both booleans, or null for anything else
 * (`#unreadable` included: it is no JSON).
 */
export function parseVaultStatus(text) {
  let value
  try {
    value = JSON.parse(text)
  } catch {
    return null
  }
  if (!value || typeof value.initialized !== 'boolean' || typeof value.sealed !== 'boolean') return null
  return { initialized: value.initialized, sealed: value.sealed }
}

/** The signals of one set of readings, alerts first; an empty list means healthy. */
export function evaluate({ disk, memoryWeek, newOomKills, tlsLimited = 0, vault = null, swapMb, rebootRequired }) {
  const signals = []
  if (disk > DISK_CRITICAL_PERCENT) signals.push('host.disk.critical')
  else if (disk > DISK_HIGH_PERCENT) signals.push('host.disk.high')
  if (memoryWeek !== null && memoryWeek > MEMORY_WEEK_PERCENT) signals.push('host.memory.high')
  if (newOomKills > 0) signals.push('host.oom')
  if (tlsLimited >= TLS_LIMITED_ALERT_COUNT) signals.push('host.tls.limited')
  // An uninitialised Vault is a host before its key-store setup (docs/ops/key-store.md), not an outage.
  if (vault?.initialized && vault.sealed) signals.push('host.vault.sealed')
  if (swapMb >= SWAP_DIGEST_MB) signals.push('host.swap.used')
  if (rebootRequired) signals.push('host.reboot.required')
  return signals
}

/** Reads the state file: missing → empty; unreadable or of another shape → empty and `reset`. */
export function readState(file, { readFile = fs.readFileSync } = {}) {
  let text
  try {
    text = readFile(file, 'utf8')
  } catch (error) {
    return { state: emptyState(), reset: error.code !== 'ENOENT' }
  }
  let parsed = null
  try {
    parsed = validState(JSON.parse(text))
  } catch {
    parsed = null
  }
  return parsed ? { state: parsed, reset: false } : { state: emptyState(), reset: true }
}

/** Writes the state atomically (temporary file, then rename) so a killed run never leaves half a file. */
export function writeState(file, state, { writeFile = fs.writeFileSync, rename = fs.renameSync } = {}) {
  const temporary = `${file}.tmp`
  writeFile(temporary, `${JSON.stringify(state)}\n`, { mode: 0o600 })
  rename(temporary, file)
}

function settings(env) {
  return {
    procDir: env.HOST_CHECK_PROC_DIR || DEFAULTS.procDir,
    diskPath: env.HOST_CHECK_DISK_PATH || DEFAULTS.diskPath,
    stateDir: env.HOST_CHECK_STATE_DIR || DEFAULTS.stateDir,
    rebootRequired: env.HOST_CHECK_REBOOT_REQUIRED === '1',
  }
}

// Reads every input; returns the readings or `{ reason }` naming the first input that could not be read.
function readInputs(config, { readFile, statfs }) {
  let meminfo
  let vmstat
  try {
    meminfo = parseMeminfo(readFile(path.join(config.procDir, 'meminfo'), 'utf8'))
    vmstat = parseOomKills(readFile(path.join(config.procDir, 'vmstat'), 'utf8'))
  } catch {
    return { reason: 'proc-unreadable' }
  }
  if (!meminfo) return { reason: 'meminfo-unparsed' }
  if (vmstat === null) return { reason: 'vmstat-unparsed' }
  let disk
  try {
    disk = diskPercent(statfs(config.diskPath))
  } catch {
    return { reason: 'disk-unreadable' }
  }
  let tlsLog = null
  try {
    tlsLog = readFile(path.join(config.stateDir, TLS_LOG_FILE), 'utf8')
  } catch (error) {
    if (error.code !== 'ENOENT') return { reason: 'app-logs-unreadable' }
  }
  if (tlsLog !== null && tlsLog.split('\n')[0].trim() === TLS_LOG_UNREADABLE) return { reason: 'app-logs-unreadable' }
  let vault = null
  try {
    vault = parseVaultStatus(readFile(path.join(config.stateDir, VAULT_STATUS_FILE), 'utf8'))
    if (!vault) return { reason: 'vault-status-unreadable' }
  } catch (error) {
    if (error.code !== 'ENOENT') return { reason: 'vault-status-unreadable' }
  }
  return { meminfo, oomKills: vmstat, disk, tlsLog, vault }
}

export async function main({
  env = process.env,
  now = () => new Date(),
  stdout = process.stdout.write.bind(process.stdout),
  readFile = fs.readFileSync,
  statfs = fs.statfsSync,
  writeFile = fs.writeFileSync,
  rename = fs.renameSync,
  fetchImpl = fetch,
} = {}) {
  const at = now()
  const line = (event, fields) => stdout(`${formatOpsLine(event, fields, { now: () => at.getTime() })}\n`)
  const ping = async (outcome) => {
    const url = env[HEARTBEAT_VARIABLE]
    if (!url) return
    if (!(await pingHeartbeat(url, outcome, { fetchImpl }))) {
      // The variable name only: the URL holds the check's secret.
      stdout(`${JSON.stringify({ level: 'warn', msg: 'host.heartbeat.failed', variable: HEARTBEAT_VARIABLE })}\n`)
    }
  }
  const failed = async (reason) => {
    line('host.check.failed', { reason })
    await ping('failure')
    return 1
  }

  const config = settings(env)
  const inputs = readInputs(config, { readFile, statfs })
  if (inputs.reason) return failed(inputs.reason)

  const stateFile = path.join(config.stateDir, 'state.json')
  const previous = readState(stateFile, { readFile })
  const memory = memoryPercent(inputs.meminfo)
  const next = addReading(previous.state, { now: at, memory, oomKills: inputs.oomKills })
  // Without the log file (a host script one release older) nothing is counted and the last counted time stays.
  let tlsLimited
  if (inputs.tlsLog === null) {
    if (previous.state.tlsCountedUntil !== undefined) next.state.tlsCountedUntil = previous.state.tlsCountedUntil
  } else {
    tlsLimited = countTlsLimited(inputs.tlsLog, { since: previous.state.tlsCountedUntil ?? null, until: at })
    next.state.tlsCountedUntil = at.toISOString()
  }
  const fields = {
    diskPercent: inputs.disk,
    memoryPercent: memory,
    memoryWeekPercent: next.memoryWeekPercent ?? undefined,
    swapUsedMb: swapUsedMb(inputs.meminfo),
    oomKills: next.newOomKills,
    tlsLimited,
    vaultSealed: inputs.vault ? inputs.vault.sealed : undefined,
    stateReset: previous.reset || undefined,
  }
  const signals = evaluate({
    disk: inputs.disk,
    memoryWeek: next.memoryWeekPercent,
    newOomKills: next.newOomKills,
    tlsLimited,
    vault: inputs.vault,
    swapMb: fields.swapUsedMb,
    rebootRequired: config.rebootRequired,
  })
  try {
    writeState(stateFile, next.state, { writeFile, rename })
  } catch {
    for (const signal of signals) line(signal, fields)
    return failed('state-unwritable')
  }
  if (signals.length === 0) line('host.ok', fields)
  for (const signal of signals) line(signal, fields)
  const alert = signals.some((signal) => OPS_EVENTS[signal].outcome === 'failure')
  await ping(alert ? 'failure' : 'success')
  return 0
}

/* node:coverage ignore next 3 */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main()
}
