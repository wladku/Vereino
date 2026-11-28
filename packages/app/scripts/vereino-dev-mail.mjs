// Prints the newest e-mails of the local `OM_TEST_MODE` e-mail capture (#912): a local setup has no e-mail provider,
// so the super-admin's second-factor sign-in code (#736) and every other e-mail land in a capture file instead.
// Usage: yarn dev:mail [--to <address>] [--count <n>]
//   --to     only e-mails sent to this address (case-insensitive)
//   --count  how many of the newest e-mails to print (default 1), oldest of them first
// The capture file is OM_TEST_EMAIL_CAPTURE_PATH from the process environment or packages/app/.env (a relative path
// counts from packages/app), else the platform default in the OS temp directory. Exit code 1 when nothing matched.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
/** The platform's capture file when OM_TEST_EMAIL_CAPTURE_PATH is unset (`@open-mercato/shared/lib/email/send`). */
export const DEFAULT_CAPTURE_FILE = path.join(os.tmpdir(), 'open-mercato-email-capture.jsonl')

/**
 * @param {string[]} argv
 * @returns {{ to: string | null, count: number } | { error: string }}
 */
export function parseArgs(argv) {
  let to = null
  let count = 1
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index]
    const value = argv[index + 1]
    if (flag === '--to' && value) {
      to = value.trim().toLowerCase()
    } else if (flag === '--count' && value && /^[1-9]\d*$/.test(value)) {
      count = Number(value)
    } else {
      return { error: `unknown or incomplete option: ${flag} (usage: yarn dev:mail [--to <address>] [--count <n>])` }
    }
    index += 1
  }
  return { to, count }
}

/**
 * One KEY=value line of an env file; surrounding quotes are dropped, a commented line does not count.
 * @param {string} source
 * @param {string} key
 * @returns {string | undefined}
 */
export function readEnvValue(source, key) {
  const match = new RegExp(`^\\s*${key}\\s*=\\s*(.*)$`, 'm').exec(source)
  return match ? match[1].trim().replace(/^(['"])(.*)\1$/, '$2') : undefined
}

/**
 * The value of `key`: the process environment wins over the env file, as it does for the app.
 * @param {string} key
 * @param {Record<string, string | undefined>} env
 * @param {string} envText
 */
function lookup(key, env, envText) {
  return (env[key] ?? readEnvValue(envText, key) ?? '').trim()
}

/**
 * The capture file the app writes to, and whether `OM_TEST_MODE` is on.
 * @param {Record<string, string | undefined>} env
 * @param {string} envText the content of packages/app/.env ('' when it does not exist)
 * @param {string} [appRoot]
 */
export function resolveCapture(env, envText, appRoot = APP_ROOT) {
  const configured = lookup('OM_TEST_EMAIL_CAPTURE_PATH', env, envText)
  const testMode = ['1', 'true', 'yes', 'on'].includes(lookup('OM_TEST_MODE', env, envText).toLowerCase())
  return { file: configured ? path.resolve(appRoot, configured) : DEFAULT_CAPTURE_FILE, testMode }
}

/**
 * @typedef {{ to?: unknown, subject?: unknown, text?: unknown, links?: unknown, capturedAt?: unknown }} CapturedEmail
 */

/**
 * The newest `count` e-mails of a capture (JSON lines), oldest first; a line that is no JSON object is skipped.
 * @param {string} text
 * @param {{ to: string | null, count: number }} filter
 * @returns {CapturedEmail[]}
 */
export function newestEmails(text, { to, count }) {
  /** @type {CapturedEmail[]} */
  const emails = []
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim().startsWith('{')) continue
    try {
      emails.push(JSON.parse(line))
    } catch {
      // A line cut off while the app was writing it.
    }
  }
  const matching = to === null ? emails : emails.filter((email) => String(email.to).toLowerCase() === to)
  return matching.slice(-count)
}

/**
 * The sign-in code of a second-factor e-mail (its subject ends with `123 456`), or null.
 * @param {unknown} subject
 */
export function signInCode(subject) {
  const match = /(\d{3}) (\d{3})\s*$/.exec(String(subject))
  return match ? `${match[1]}${match[2]}` : null
}

/**
 * @param {CapturedEmail} email
 * @returns {string[]}
 */
export function formatEmail(email) {
  const lines = [
    `${String(email.capturedAt ?? '(no time)')}  to ${String(email.to)}`,
    `Subject: ${String(email.subject)}`,
  ]
  const code = signInCode(email.subject)
  if (code) lines.push(`Sign-in code: ${code}`)
  if (typeof email.text === 'string' && email.text) lines.push(email.text)
  if (Array.isArray(email.links) && email.links.length > 0) lines.push(`Links: ${email.links.join(' ')}`)
  return lines
}

/**
 * @param {{ argv: string[], env: Record<string, string | undefined>, readFile: (file: string) => string | null, log: (line: string) => void, appRoot?: string }} options
 * @returns {number} the exit code
 */
export function run({ argv, env, readFile, log, appRoot = APP_ROOT }) {
  const options = parseArgs(argv)
  if ('error' in options) {
    log(options.error)
    return 1
  }
  const { file, testMode } = resolveCapture(env, readFile(path.join(appRoot, '.env')) ?? '', appRoot)
  log(`E-mail capture: ${file}`)
  if (!testMode) {
    log('OM_TEST_MODE is not on: set OM_TEST_MODE=1 in packages/app/.env (local runs only) and restart yarn dev.')
  }
  const emails = newestEmails(readFile(file) ?? '', options)
  if (emails.length === 0) {
    log(options.to === null ? 'No e-mail captured yet.' : `No e-mail to ${options.to} captured yet.`)
    return 1
  }
  for (const email of emails) log(['', ...formatEmail(email)].join('\n'))
  return 0
}

/** @param {string} file */
export function readFileOrNull(file) {
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null
}

/* node:coverage disable */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = run({ argv: process.argv.slice(2), env: process.env, readFile: readFileOrNull, log: console.log })
}
/* node:coverage enable */
