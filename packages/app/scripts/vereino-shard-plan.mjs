// Duration-balanced integration shards (#1009).
// Playwright's own `--shard i/n` cuts the alphabetically sorted spec files into runs of equal test counts, so slow
// files that sit next to each other (the `foundation` sweeps, ISSUE-628) land in one shard: on 2026-12-01 shard 4 of 8
// held 35 min of tests and shard 7 held 16, and shard 4 ran into the 45 min job timeout. Instead the Playwright config
// reads `VEREINO_SHARD=i/n` (set by `vereino-ephemeral.mjs --shard i/n`) and runs only the files this module assigns
// to shard i: longest file first, each to the shard with the least time so far, by the per-file CI times in
// DURATIONS_FILE. A file the table does not know (a new test) counts as the mean of the known files.
// Usage: node scripts/vereino-shard-plan.mjs update <results.json>...   rewrite DURATIONS_FILE from the JSON reports
//                                                                       of full CI runs (every shard's, or files drop
//                                                                       out); several runs give each file its mean
//        node scripts/vereino-shard-plan.mjs show <n>                    print the planned minutes of n shards
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { APP_ROOT } from './vereino-paths.mjs'

/** Per-file test time in milliseconds, keyed by the spec path relative to the app root (as Playwright reports it). */
export const DURATIONS_FILE = '.ai/qa/shard-durations.json'
export const SHARD_ENV = 'VEREINO_SHARD'
/** Weight of an unknown file when the table knows none of the files either. */
export const FALLBACK_FILE_MS = 30_000

/** `{ current, total }` of a shard `i/n` with 1 <= i <= n, or null for anything else. */
export function parseShard(value) {
  const match = /^(\d+)\/(\d+)$/.exec(value ?? '')
  if (!match) return null
  const current = Number(match[1])
  const total = Number(match[2])
  return current >= 1 && current <= total ? { current, total } : null
}

/** Splits `files` into `total` shards of about equal time; each shard keeps the input order of its files. */
export function planShards(files, durations, total) {
  const known = files.filter((file) => Number.isFinite(durations[file]))
  const unknownMs =
    known.length > 0 ? known.reduce((sum, file) => sum + durations[file], 0) / known.length : FALLBACK_FILE_MS
  const weight = (file) => (Number.isFinite(durations[file]) ? durations[file] : unknownMs)
  const loads = Array.from({ length: total }, () => 0)
  const shardOf = new Map()
  const longestFirst = [...files].sort((a, b) => weight(b) - weight(a) || (a < b ? -1 : 1))
  for (const file of longestFirst) {
    const lightest = loads.indexOf(Math.min(...loads))
    shardOf.set(file, lightest)
    loads[lightest] += weight(file)
  }
  const shards = loads.map((ms) => ({ ms, files: [] }))
  for (const file of files) shards[shardOf.get(file)].files.push(file)
  return shards
}

/**
 * The spec list of a scoped CI run (#1405): `SPECS_ENV` holds the JSON array `scripts/ci-scope.mjs` computed, spec paths
 * relative to the app root. Unset or empty means every spec (the full suite).
 */
export const SPECS_ENV = 'VEREINO_SPECS'

/** The specs of `SPECS_ENV`'s value, or null for the full suite. Anything but a JSON array of strings throws. */
export function parseSpecs(value) {
  if (!value || !value.trim()) return null
  const specs = JSON.parse(value)
  if (!Array.isArray(specs) || specs.some((spec) => typeof spec !== 'string'))
    throw new Error(`${SPECS_ENV} must be a JSON array of spec paths`)
  return specs.length ? specs : null
}

/**
 * The files Playwright runs: all of them without a shard, else the planned files of `shard` (`i/n`). Files under
 * `ignoredRoots` (the config's `testIgnore`, e.g. the platform's own specs in `node_modules`) never run, so they are
 * left out of the plan rather than weighing on a shard. `only` (`parseSpecs`) narrows the files to a scoped run's specs
 * before the plan, so its shards split only those.
 */
export function shardTestMatch({ files: allFiles, shard, durations, ignoredRoots = [], only = null }) {
  const files = only ? allFiles.filter((file) => only.includes(file)) : allFiles
  if (!shard) return files
  const parsed = parseShard(shard)
  if (!parsed) throw new Error(`${SHARD_ENV} must be i/n with 1 <= i <= n, got "${shard}"`)
  const runnable = files.filter((file) => !ignoredRoots.some((root) => file.startsWith(`${root}/`)))
  return planShards(runnable, durations, parsed.total)[parsed.current - 1].files
}

/** DURATIONS_FILE of `appRoot`, or no durations when it does not exist yet. */
export function readDurations(appRoot = APP_ROOT, readFile = fs.readFileSync) {
  const file = path.join(appRoot, DURATIONS_FILE)
  let text
  try {
    text = readFile(file, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return {}
    throw error
  }
  return JSON.parse(text)
}

/**
 * Per-file time of Playwright JSON reports, in sorted file order: every result of every test, retries included, summed
 * per report and averaged over the reports that hold the file. One CI run's shard reports hold each file once, so they
 * give its time as measured; the reports of several runs give its mean, which evens out a slow runner or a slow
 * moment (#1705: one run's times left a planned 31 min shard taking 46 min in the next run).
 */
export function durationsFromReports(reports) {
  const totals = new Map()
  const counts = new Map()
  const sumSuite = (suite) => {
    let ms = 0
    for (const spec of suite.specs ?? [])
      for (const test of spec.tests) for (const result of test.results) ms += result.duration
    for (const child of suite.suites ?? []) ms += sumSuite(child)
    return ms
  }
  for (const report of reports) {
    const inReport = new Map()
    for (const fileSuite of report.suites ?? [])
      inReport.set(fileSuite.file, (inReport.get(fileSuite.file) ?? 0) + sumSuite(fileSuite))
    for (const [file, ms] of inReport) {
      totals.set(file, (totals.get(file) ?? 0) + ms)
      counts.set(file, (counts.get(file) ?? 0) + 1)
    }
  }
  return Object.fromEntries(
    [...totals.keys()].sort().map((file) => [file, Math.round(totals.get(file) / counts.get(file))]),
  )
}

const USAGE = 'usage: vereino-shard-plan.mjs update <results.json>... | show <shard-count>'

export function runCli({
  argv = process.argv.slice(2),
  appRoot = APP_ROOT,
  readFile = fs.readFileSync,
  writeFile = fs.writeFileSync,
  log = console.log,
  error = console.error,
}) {
  const [command, ...rest] = argv
  if (command === 'update' && rest.length > 0) {
    const next = durationsFromReports(rest.map((file) => JSON.parse(readFile(file, 'utf8'))))
    writeFile(path.join(appRoot, DURATIONS_FILE), `${JSON.stringify(next, null, 2)}\n`)
    const minutes = Object.values(next).reduce((sum, ms) => sum + ms, 0) / 60_000
    log(`shard-plan: ${String(Object.keys(next).length)} file(s), ${minutes.toFixed(1)} min in ${DURATIONS_FILE}`)
    return 0
  }
  if (command === 'show' && /^[1-9]\d*$/.test(rest[0] ?? '')) {
    const durations = readDurations(appRoot, readFile)
    const shards = planShards(Object.keys(durations), durations, Number(rest[0]))
    shards.forEach((shard, index) => {
      log(
        `shard ${String(index + 1)}/${String(shards.length)}: ${(shard.ms / 60_000).toFixed(1)} min, ${String(shard.files.length)} file(s)`,
      )
    })
    return 0
  }
  error(USAGE)
  return 1
}

/* node:coverage ignore next 3 */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = runCli({})
}
