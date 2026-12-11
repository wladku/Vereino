#!/usr/bin/env node
// Trusted origins and build manifest of the Android app (Google Play spec DD-GP04, DD-GP05, REQ-GP03, REQ-GP10;
// TEST-GP08; E40-S04 #1193; security finding M-17, #1241).
//
//   node scripts/android-origins.mjs check [--root <repo-root>]
//   node scripts/android-origins.mjs check-origins --flavour production|staging --origins-file <path>
//   node scripts/android-origins.mjs write --flavour production|staging --out <dir> [--origins-file <path>]
//        [--version-code <n>] [--version-name <name>] [--icon-url <url>] [--root <repo-root>]
//
// The app is a Trusted Web Activity built with Bubblewrap from `android/twa-manifest.json`. A TWA opens full screen
// only on the origins its package lists (no wildcard), and every club is its own origin (D-036). The club origins are a
// private release input, never a repository file (DD-GP04, M-17): the operator saves the output of
// `yarn mercato club_core list-origins` (one club origin per line) as the `ANDROID_TRUSTED_ORIGINS` secret of the
// release environment, and the release workflow hands it to `write` as `--origins-file` (docs/ops/android-release.md).
//
// `check` validates the base manifest and `android/released-versions.json`, and refuses any committed
// `android/trusted-origins*` file; it is the `android:check` step of `yarn verify`. `check-origins` validates one club
// origin file for a flavour without printing it (the operator's check before setting the secret). `write` validates
// the same and writes `<out>/twa-manifest.json` for one flavour: its package id, host and names, the version, and
// `additionalTrustedOrigins` (the club origins, sorted; none without `--origins-file`). The release workflow
// (.github/workflows/android.yml) then generates the Gradle project from it with Bubblewrap and builds the bundle.
// `write` prints `key=value` lines (package id, version code and name, origin counts, the list's date and age) for
// `$GITHUB_OUTPUT`, never an origin.
//
// The origin file may start with a dated comment line `# YYYY-MM-DD`, the day the list was taken (#1296): GitHub never
// tells a job when a secret was last set, so the operator writes the date. `check-origins` requires it, `write` reports
// it with its age (`fresh` up to one calendar month, `stale` after, `unknown` without a date) for the release summary.
//
// A list is valid when it has at most MAX_ORIGINS exact origins (`https://host`, lower case, no path, query, fragment,
// port, user or wildcard), without duplicates, whose first entry is the flavour's instance origin (added by the script)
// and whose other entries are one-label club origins under the instance's parent domain (never `app` itself).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const BASE_MANIFEST = 'android/twa-manifest.json'
export const RELEASED_VERSIONS = 'android/released-versions.json'
export const RELEASE_PLEASE_MANIFEST = '.release-please-manifest.json'
export const MAX_ORIGINS = 500
/** Google Play's largest accepted version code. */
export const MAX_VERSION_CODE = 2_100_000_000
export const START_URL = '/find-club'
/** Committed club origin lists are refused (M-17): any file in `android/` whose name starts with this. */
export const PUBLIC_ORIGINS_PREFIX = 'trusted-origins'
/** The release environment's secret that holds the club origins, one per line (DD-GP04). */
export const ORIGINS_SECRET = 'ANDROID_TRUSTED_ORIGINS'
export const FALLBACK_TYPE = 'customtabs'

/** The two builds of the app (TEST-GP11: the staging build has its own package id and origin list). */
export const FLAVOURS = {
  production: {
    instanceOrigin: 'https://app.vereino.org',
    packageId: 'org.vereino.app',
    name: 'Vereino',
    launcherName: 'Vereino',
  },
  staging: {
    instanceOrigin: 'https://app.staging.vereino.org',
    packageId: 'org.vereino.app.staging',
    name: 'Vereino Staging',
    launcherName: 'Vereino S',
  },
}

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
const VERSION_NAME = /^[0-9A-Za-z][0-9A-Za-z.+-]{0,49}$/

/**
 * Problems of one origin list for one flavour; an empty array means valid.
 * @param {unknown} list
 * @param {string} instanceOrigin
 * @returns {string[]}
 */
export function validateOrigins(list, instanceOrigin) {
  if (!Array.isArray(list)) return ['must be a JSON array of origins']
  if (list.length === 0) return [`must start with the instance origin ${instanceOrigin}`]
  const errors = []
  if (list.length > MAX_ORIGINS)
    errors.push(`has ${String(list.length)} origins, at most ${String(MAX_ORIGINS)} allowed`)
  if (list[0] !== instanceOrigin) errors.push(`first entry must be the instance origin ${instanceOrigin}`)
  const parentDomain = new URL(instanceOrigin).hostname.split('.').slice(1).join('.')
  /** @type {Map<string, number>} */
  const seen = new Map()
  list.forEach((entry, index) => {
    const where = `entry ${String(index + 1)}`
    if (typeof entry !== 'string') {
      errors.push(`${where}: must be a string`)
      return
    }
    const first = seen.get(entry)
    if (first === undefined) seen.set(entry, index + 1)
    else errors.push(`${where}: duplicate of entry ${String(first)}`)
    if (entry.includes('*')) {
      errors.push(`${where}: wildcards are not allowed`)
      return
    }
    let url
    try {
      url = new URL(entry)
    } catch {
      errors.push(`${where}: not a URL`)
      return
    }
    if (url.protocol !== 'https:') {
      errors.push(`${where}: must use https`)
      return
    }
    if (url.origin !== entry || url.port !== '') {
      errors.push(`${where}: must be an exact origin without path, query, port or trailing slash`)
      return
    }
    if (index === 0) return
    const host = url.hostname
    const label = host.slice(0, host.length - parentDomain.length - 1)
    if (!host.endsWith(`.${parentDomain}`) || !LABEL.test(label) || label === 'app') {
      errors.push(`${where}: must be a club origin https://<club>.${parentDomain}`)
    }
  })
  return errors
}

/**
 * Problems of the released versions file; an empty array means valid.
 * @param {unknown} data
 * @returns {string[]}
 */
export function validateReleasedVersions(data) {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return ['must be an object with one array per flavour']
  }
  const errors = []
  for (const flavour of Object.keys(FLAVOURS)) {
    const entries = /** @type {Record<string, unknown>} */ (data)[flavour]
    if (!Array.isArray(entries)) {
      errors.push(`${flavour}: must be an array`)
      continue
    }
    let previous = 0
    entries.forEach((entry, index) => {
      const where = `${flavour} entry ${String(index + 1)}`
      const code = entry?.versionCode
      if (!Number.isInteger(code) || code < 1 || code > MAX_VERSION_CODE) {
        errors.push(`${where}: versionCode must be an integer from 1 to ${String(MAX_VERSION_CODE)}`)
        return
      }
      if (code <= previous)
        errors.push(`${where}: versionCode ${String(code)} must be greater than ${String(previous)}`)
      previous = code
      if (typeof entry.versionName !== 'string' || !VERSION_NAME.test(entry.versionName)) {
        errors.push(`${where}: versionName must be a version such as 1.2.0`)
      }
      if (typeof entry.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date)) {
        errors.push(`${where}: date must be YYYY-MM-DD`)
      }
    })
  }
  return errors
}

/**
 * The highest version code recorded for a flavour, 0 when none (the file is validated first).
 * @param {Record<string, { versionCode: number }[]>} released
 * @param {string} flavour
 */
export function lastVersionCode(released, flavour) {
  return released[flavour].reduce((max, entry) => Math.max(max, entry.versionCode), 0)
}

/**
 * Problems of the committed base manifest; an empty array means valid.
 * @param {unknown} manifest
 * @returns {string[]}
 */
export function validateBaseManifest(manifest) {
  if (manifest === null || typeof manifest !== 'object' || Array.isArray(manifest)) return ['must be a JSON object']
  const m = /** @type {Record<string, unknown>} */ (manifest)
  const errors = []
  const production = FLAVOURS.production
  if (m.packageId !== production.packageId) errors.push(`packageId must be ${production.packageId}`)
  if (m.host !== new URL(production.instanceOrigin).hostname) {
    errors.push(`host must be ${new URL(production.instanceOrigin).hostname}`)
  }
  if (m.startUrl !== START_URL) errors.push(`startUrl must be ${START_URL}`)
  if (m.fallbackType !== FALLBACK_TYPE) errors.push(`fallbackType must be ${FALLBACK_TYPE} (DD-GP11)`)
  if (m.enableNotifications !== true) errors.push('enableNotifications must be true (DD-GP08, phase 4)')
  if (typeof m.iconUrl !== 'string' || m.iconUrl === '') errors.push('iconUrl must be set')
  if (Array.isArray(m.additionalTrustedOrigins) && m.additionalTrustedOrigins.length > 0) {
    errors.push(
      `additionalTrustedOrigins must stay empty here; the club origins are a release input (${ORIGINS_SECRET})`,
    )
  }
  return errors
}

function readJson(rootDir, file, errors) {
  const full = path.join(rootDir, file)
  if (!fs.existsSync(full)) {
    errors.push(`${file}: file not found`)
    return undefined
  }
  try {
    return JSON.parse(fs.readFileSync(full, 'utf8'))
  } catch (cause) {
    errors.push(`${file}: invalid JSON (${/** @type {Error} */ (cause).message})`)
    return undefined
  }
}

/**
 * Committed club origin lists in `android/` (M-17: the club list never enters the public repository).
 * @param {string} rootDir
 * @returns {string[]}
 */
export function publicOriginFiles(rootDir) {
  const dir = path.join(rootDir, 'android')
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir)
    .filter((name) => name.startsWith(PUBLIC_ORIGINS_PREFIX))
    .sort()
    .map((name) => `android/${name}`)
}

/**
 * Reads and validates the committed inputs of the Android build.
 * @param {string} rootDir
 */
export function loadInputs(rootDir) {
  const errors = []
  const base = readJson(rootDir, BASE_MANIFEST, errors)
  if (base !== undefined) errors.push(...validateBaseManifest(base).map((e) => `${BASE_MANIFEST}: ${e}`))
  const released = readJson(rootDir, RELEASED_VERSIONS, errors)
  if (released !== undefined)
    errors.push(...validateReleasedVersions(released).map((e) => `${RELEASED_VERSIONS}: ${e}`))
  for (const file of publicOriginFiles(rootDir)) {
    errors.push(
      `${file}: club origins must not be committed (DD-GP04); delete the file and keep the list in the ${ORIGINS_SECRET} secret of the release environment`,
    )
  }
  return { errors, base, released }
}

/**
 * The club origins of a release input: one origin per line, blank lines and surrounding spaces ignored (the output
 * of `club_core list-origins`). Comment lines (`#`) are not origins; `parseOriginsInput` reads the dated one.
 * @param {string} text
 * @returns {string[]}
 */
export function parseClubOrigins(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'))
}

const DATE_COMMENT = /^#\s*(\S*)\s*$/
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * Whether a string is a real calendar date `YYYY-MM-DD`.
 * @param {string} value
 */
export function isCalendarDate(value) {
  const match = ISO_DATE.exec(value)
  if (!match) return false
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  return date.toISOString().slice(0, 10) === value
}

/**
 * The day one calendar month after a date, clamped to the last day of that month (2026-01-31 → 2026-02-28).
 * @param {string} date `YYYY-MM-DD`, a calendar date
 * @returns {string}
 */
export function oneMonthAfter(date) {
  const [year, month, day] = date.split('-').map(Number)
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, month, Math.min(day, lastDay))).toISOString().slice(0, 10)
}

/**
 * How old a dated list is on `today` (Q-GP10: a release at least monthly, #1296): `fresh` up to one calendar month
 * after its date, `stale` after that, `unknown` without a date.
 * @param {string | undefined} date
 * @param {string} today `YYYY-MM-DD`
 * @returns {'fresh' | 'stale' | 'unknown'}
 */
export function originsAge(date, today) {
  if (date === undefined) return 'unknown'
  return today > oneMonthAfter(date) ? 'stale' : 'fresh'
}

/**
 * A release input with its date (#1296): an optional first line `# YYYY-MM-DD`, the day the operator ran
 * `club_core list-origins`, then one club origin per line. The date must be a calendar date not after `today`; any
 * other comment line is refused. Problems never quote an origin.
 * @param {string} text
 * @param {string} today `YYYY-MM-DD`
 * @returns {{ date: string | undefined, origins: string[], errors: string[] }}
 */
export function parseOriginsInput(text, today) {
  const lines = text.split(/\r?\n/).map((line) => line.trim())
  const firstIndex = lines.findIndex((line) => line !== '')
  /** @type {string | undefined} */
  let date
  const errors = []
  lines.forEach((line, index) => {
    if (!line.startsWith('#')) return
    const where = `line ${String(index + 1)}`
    if (index !== firstIndex) {
      errors.push(`${where}: only the first line may be a comment, the date of the list (# YYYY-MM-DD)`)
      return
    }
    const value = DATE_COMMENT.exec(line)?.[1] ?? ''
    if (!isCalendarDate(value)) errors.push(`${where}: the date comment must be # YYYY-MM-DD`)
    else if (value > today) errors.push(`${where}: the date ${value} is in the future`)
    else date = value
  })
  return { date, origins: parseClubOrigins(text), errors }
}

/**
 * Reads one club origin file and returns the flavour's full list (instance origin first) and the list's date.
 * Problems go to `errors` without quoting the file's content beyond the offending entry.
 * @param {string} file
 * @param {keyof typeof FLAVOURS} flavour
 * @param {string[]} errors
 * @param {string} [today] `YYYY-MM-DD`, default the current UTC day
 * @returns {{ origins: string[], date: string | undefined }}
 */
export function loadClubOrigins(file, flavour, errors, today = new Date().toISOString().slice(0, 10)) {
  const instanceOrigin = FLAVOURS[flavour].instanceOrigin
  if (!fs.existsSync(file)) {
    errors.push('--origins-file: file not found')
    return { origins: [instanceOrigin], date: undefined }
  }
  const input = parseOriginsInput(fs.readFileSync(file, 'utf8'), today)
  errors.push(...input.errors.map((e) => `--origins-file ${e}`))
  const list = [instanceOrigin, ...input.origins]
  const problems = validateOrigins(list, instanceOrigin)
  errors.push(...problems.map((e) => `--origins-file (entry 1 is the instance origin): ${e}`))
  return { origins: list, date: input.date }
}

/**
 * The Bubblewrap manifest of one flavour.
 * @param {Record<string, unknown>} base
 * @param {keyof typeof FLAVOURS} flavour
 * @param {string[]} origins validated list, instance origin first
 * @param {{ versionCode: number, versionName: string, iconUrl?: string }} version
 */
export function buildManifest(base, flavour, origins, { versionCode, versionName, iconUrl }) {
  const config = FLAVOURS[flavour]
  const icon = iconUrl ?? base.iconUrl
  return {
    ...base,
    packageId: config.packageId,
    host: new URL(config.instanceOrigin).hostname,
    name: config.name,
    launcherName: config.launcherName,
    startUrl: START_URL,
    iconUrl: icon,
    maskableIconUrl: base.maskableIconUrl === undefined ? undefined : icon,
    appVersionCode: versionCode,
    appVersion: versionName,
    additionalTrustedOrigins: origins.slice(1).sort(),
  }
}

function option(argv, name) {
  const index = argv.indexOf(name)
  return index >= 0 ? argv[index + 1] : undefined
}

/**
 * @param {{ argv?: string[], cwd?: string, log?: (line: string) => void, error?: (line: string) => void,
 *   now?: Date }} [options]
 * @returns {number}
 */
export function runCli({
  argv = process.argv.slice(2),
  cwd = process.cwd(),
  log = (line) => console.log(line),
  error = (line) => console.error(line),
  now = new Date(),
} = {}) {
  const today = now.toISOString().slice(0, 10)
  const command = argv[0]
  const rootArg = option(argv, '--root')
  const rootDir = rootArg ? path.resolve(rootArg) : cwd
  if (command !== 'check' && command !== 'check-origins' && command !== 'write') {
    error(
      'usage: android-origins.mjs check | check-origins --flavour production|staging --origins-file <path>' +
        ' | write --flavour production|staging --out <dir> [--origins-file <path>] [--version-code <n>]',
    )
    return 2
  }
  const flavour = option(argv, '--flavour')
  const originsArg = option(argv, '--origins-file')
  const flavourErrors = []
  if (flavour === undefined || !Object.hasOwn(FLAVOURS, flavour)) {
    flavourErrors.push(`--flavour must be one of: ${Object.keys(FLAVOURS).join(', ')}`)
  }
  const key = /** @type {keyof typeof FLAVOURS} */ (flavour)
  /** The flavour's full list (the instance origin, then the club origins of `--origins-file` when given) and its date. */
  const readOrigins = (errors) => {
    if (flavourErrors.length > 0) return { origins: [], date: undefined }
    if (!originsArg) return { origins: [FLAVOURS[key].instanceOrigin], date: undefined }
    return loadClubOrigins(path.resolve(cwd, originsArg), key, errors, today)
  }

  if (command === 'check-origins') {
    const errors = [...flavourErrors]
    if (!originsArg) errors.push('--origins-file <path> is required')
    const { origins, date } = readOrigins(errors)
    // The operator checks the list right before setting the secret: it must carry its date (#1296).
    if (errors.length === 0 && date === undefined) {
      errors.push(`--origins-file: the first line must be the date of the list, # ${today} (docs/ops/android-release.md)`)
    }
    if (errors.length === 0) {
      const age = originsAge(date, today) === 'stale' ? 'older than one month, refresh it' : 'fresh'
      log(`android:check-origins: ${flavour} ${String(origins.length - 1)} club origin(s) valid, dated ${date} (${age})`)
      return 0
    }
    for (const message of errors) error(message)
    error(`android:check-origins: ${String(errors.length)} problem(s)`)
    return 1
  }

  const { errors, base, released } = loadInputs(rootDir)
  if (command === 'check') {
    if (errors.length === 0) {
      log(
        `android:check: base manifest and released versions valid; no committed club origins (${ORIGINS_SECRET} is a release input)`,
      )
      return 0
    }
    for (const message of errors) error(message)
    error(`android:check: ${String(errors.length)} problem(s)`)
    return 1
  }

  const out = option(argv, '--out')
  errors.push(...flavourErrors)
  if (!out) errors.push('--out <dir> is required')
  const last = errors.length === 0 ? lastVersionCode(released, key) : 0
  const codeArg = option(argv, '--version-code')
  const versionCode = codeArg === undefined ? last + 1 : Number(codeArg)
  if (!Number.isInteger(versionCode) || versionCode < 1 || versionCode > MAX_VERSION_CODE) {
    errors.push(`--version-code must be an integer from 1 to ${String(MAX_VERSION_CODE)}`)
  } else if (versionCode <= last) {
    errors.push(
      `--version-code ${String(versionCode)} must be greater than ${String(last)}, the last code in ${RELEASED_VERSIONS}`,
    )
  }
  let versionName = option(argv, '--version-name')
  if (versionName === undefined) {
    const releasePlease = readJson(rootDir, RELEASE_PLEASE_MANIFEST, errors)
    versionName = releasePlease?.['.']
  }
  if (typeof versionName !== 'string' || !VERSION_NAME.test(versionName)) {
    errors.push('--version-name (or the version in .release-please-manifest.json) must be a version such as 1.2.0')
  }
  const { origins, date } = readOrigins(errors)
  const iconUrl = option(argv, '--icon-url')
  if (errors.length > 0) {
    for (const message of errors) error(message)
    error(`android-origins write: ${String(errors.length)} problem(s)`)
    return 1
  }
  const manifest = buildManifest(base, key, origins, {
    versionCode,
    versionName: /** @type {string} */ (versionName),
    iconUrl,
  })
  const outDir = path.resolve(cwd, /** @type {string} */ (out))
  fs.mkdirSync(outDir, { recursive: true })
  fs.writeFileSync(path.join(outDir, 'twa-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  log(`package_id=${manifest.packageId}`)
  log(`version_code=${String(versionCode)}`)
  log(`version_name=${String(versionName)}`)
  log(`trusted_origins=${String(origins.length)}`)
  log(`club_origins=${String(origins.length - 1)}`)
  log(`origins_date=${date ?? 'unknown'}`)
  log(`origins_age=${originsAge(date, today)}`)
  return 0
}

/* node:coverage ignore next 3 */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = runCli()
}
