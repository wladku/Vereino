#!/usr/bin/env node
// Compose rules of a host of Vereino's own (VPS spec `.ai/specs/2026-11-29-vereino-own-vps.md`, BR-H4, DD-H08, DD-H17,
// *Memory and plan sizing*; a step of `yarn verify`).
//
//   node scripts/vps-compose-check.mjs [--root <repo-root>] [<compose file> …]   (default: deploy/vps/compose.yml)
//
// For every service of each file:
//   - only `caddy` publishes `ports` (Docker's own iptables rules bypass a host firewall, so this rule, not the
//     firewall, keeps PostgreSQL, Redis and Vault private);
//   - a `mem_limit` is set;
//   - the image is pinned by digest: `…@sha256:<64 hex>`, or `…@${NAME:?…}`, a required digest variable that
//     `vereino-deploy` fills; never a tag, never `build:`;
//   - the `local` log driver with `max-size` and `max-file` (DD-H17);
//   - a service of the app image (`…/vereino-app@…`) requires `VEREINO_ENVIRONMENT` (`${VEREINO_ENVIRONMENT:?…}`).
// And the Redis service runs with `--requirepass`, `--appendonly yes` and `--maxmemory-policy noeviction`.
//
// The file is read with a small YAML subset (block mappings and sequences, plain and quoted scalars, flow sequences of
// scalars, comments), which is all the Compose file needs; anything else (anchors, aliases, tags, block scalars, flow
// mappings, a mapping inside a sequence, tabs) is reported as a problem instead of being guessed at.
// Exits 0 when every file passes, 1 listing each problem.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const DEFAULT_FILE = 'deploy/vps/compose.yml'
export const PUBLISHING_SERVICE = 'caddy'
export const REDIS_FLAGS = ['--requirepass', '--appendonly yes', '--maxmemory-policy noeviction']
export const LOG_OPTIONS = ['max-size', 'max-file']

const DIGEST_IMAGE = /@(sha256:[0-9a-f]{64}|\$\{[A-Z][A-Z0-9_]*:\?[^}]*\})$/
const REQUIRED_ENVIRONMENT = /^\$\{VEREINO_ENVIRONMENT:\?[^}]*\}$/
const APP_IMAGE = /\/vereino-app@/

/** A YAML construct outside the supported subset, with its 1-based line. */
export class YamlSubsetError extends Error {
  constructor(line, message) {
    super(`line ${String(line)}: ${message}`)
    this.line = line
  }
}

/**
 * The index of the first character of `text` outside quotes for which `test(text, index)` holds, or -1.
 * @param {string} text
 * @param {(text: string, index: number) => boolean} test
 */
function findUnquoted(text, test) {
  let quote = null
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (quote) {
      if (char === quote) quote = null
    } else if (char === '"' || char === "'") {
      if (index === 0 || /[\s[,]/.test(text[index - 1])) quote = char
    } else if (test(text, index)) {
      return index
    }
  }
  return -1
}

/** `text` without a trailing comment (a `#` at the start or after whitespace, outside quotes). */
export function stripComment(text) {
  const at = findUnquoted(text, (value, index) => value[index] === '#' && (index === 0 || /\s/.test(value[index - 1])))
  return (at === -1 ? text : text.slice(0, at)).trimEnd()
}

/**
 * One scalar (or a flow sequence of scalars) of the subset.
 * @param {string} raw
 * @param {number} line
 * @returns {string | null | string[]}
 */
export function parseScalar(raw, line) {
  const text = raw.trim()
  if (text === '' || text === '~' || text === 'null') return null
  if (text.startsWith('"')) {
    if (!text.endsWith('"') || text.length < 2) throw new YamlSubsetError(line, 'unterminated double-quoted string')
    return JSON.parse(text)
  }
  if (text.startsWith("'")) {
    if (!text.endsWith("'") || text.length < 2) throw new YamlSubsetError(line, 'unterminated single-quoted string')
    return text.slice(1, -1).replaceAll("''", "'")
  }
  if (text.startsWith('[')) {
    if (!text.endsWith(']')) throw new YamlSubsetError(line, 'unterminated flow sequence')
    const inner = text.slice(1, -1).trim()
    if (inner === '') return []
    const items = []
    let rest = inner
    for (;;) {
      const comma = findUnquoted(rest, (value, index) => value[index] === ',')
      const item = comma === -1 ? rest : rest.slice(0, comma)
      const value = parseScalar(item, line)
      if (Array.isArray(value)) throw new YamlSubsetError(line, 'nested flow sequences are not supported')
      items.push(value)
      if (comma === -1) return items
      rest = rest.slice(comma + 1)
    }
  }
  if (/^[{&*!|>%@`]/.test(text)) throw new YamlSubsetError(line, `unsupported YAML construct: ${text}`)
  return text
}

/**
 * Splits `key: value` (or `key:`) at its first unquoted `: ` or trailing `:`; null when the text is no mapping entry.
 * @param {string} text
 */
function splitEntry(text) {
  const at = findUnquoted(text, (value, index) => value[index] === ':' && (index === value.length - 1 || value[index + 1] === ' '))
  if (at === -1) return null
  return { key: text.slice(0, at).trim(), rest: text.slice(at + 1).trim() }
}

/**
 * Parses the YAML subset described above.
 * @param {string} source
 * @returns {unknown}
 */
export function parseYamlSubset(source) {
  const lines = []
  source.split(/\r?\n/).forEach((raw, index) => {
    const line = index + 1
    if (/^\s*\t/.test(raw)) throw new YamlSubsetError(line, 'tabs are not allowed for indentation')
    const content = stripComment(raw)
    if (content.trim() === '') return
    if (content.trim() === '---' || content.trim() === '...') throw new YamlSubsetError(line, 'one document only')
    lines.push({ line, indent: content.length - content.trimStart().length, text: content.trim() })
  })
  if (lines.length === 0) return null
  const isItem = (entry) => entry.text === '-' || entry.text.startsWith('- ')

  /** @returns {[unknown, number]} */
  function block(start, indent) {
    return isItem(lines[start]) ? sequence(start, indent) : mapping(start, indent)
  }

  /** The value under an entry whose own text is empty: a deeper block, a same-indent sequence (mappings only), or null. */
  function child(next, indent, allowSameIndentSequence) {
    const entry = lines[next]
    if (entry && entry.indent > indent) return block(next, entry.indent)
    if (allowSameIndentSequence && entry && entry.indent === indent && isItem(entry)) return sequence(next, indent)
    return [null, next]
  }

  function mapping(start, indent) {
    const result = {}
    let index = start
    while (index < lines.length && lines[index].indent === indent && !isItem(lines[index])) {
      const entry = lines[index]
      const split = splitEntry(entry.text)
      if (!split) throw new YamlSubsetError(entry.line, `expected "key: value": ${entry.text}`)
      const key = parseScalar(split.key, entry.line)
      if (typeof key !== 'string') throw new YamlSubsetError(entry.line, 'a key must be a plain or quoted string')
      if (Object.hasOwn(result, key)) throw new YamlSubsetError(entry.line, `duplicate key: ${key}`)
      if (split.rest === '') {
        const [value, next] = child(index + 1, indent, true)
        result[key] = value
        index = next
      } else {
        result[key] = parseScalar(split.rest, entry.line)
        index += 1
      }
    }
    return [result, index]
  }

  function sequence(start, indent) {
    const result = []
    let index = start
    while (index < lines.length && lines[index].indent === indent && isItem(lines[index])) {
      const entry = lines[index]
      const item = entry.text.slice(1).trim()
      if (item === '') {
        const [value, next] = child(index + 1, indent, false)
        result.push(value)
        index = next
      } else {
        if (splitEntry(item)) throw new YamlSubsetError(entry.line, 'a mapping inside a sequence is not supported')
        result.push(parseScalar(item, entry.line))
        index += 1
      }
    }
    return [result, index]
  }

  const [document, next] = block(0, lines[0].indent)
  if (next < lines.length) throw new YamlSubsetError(lines[next].line, 'unexpected indentation')
  return document
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

/** The command of a service as one string (a list is joined with spaces). */
function commandText(command) {
  if (Array.isArray(command)) return command.join(' ')
  return typeof command === 'string' ? command : ''
}

/** The value of `name` in a service's `environment` (mapping or `NAME=value` list); undefined when absent. */
export function environmentValue(environment, name) {
  if (Array.isArray(environment)) {
    const entry = environment.find((item) => typeof item === 'string' && item.startsWith(`${name}=`))
    return entry === undefined ? undefined : entry.slice(name.length + 1)
  }
  return isObject(environment) && Object.hasOwn(environment, name) ? environment[name] : undefined
}

/**
 * The rule breaks of one parsed Compose document.
 * @param {unknown} document
 * @returns {string[]}
 */
export function composeProblems(document) {
  if (!isObject(document) || !isObject(document.services)) return ['no `services` mapping']
  const problems = []
  let redisSeen = false
  for (const [name, service] of Object.entries(document.services)) {
    if (!isObject(service)) {
      problems.push(`service ${name}: not a mapping`)
      continue
    }
    if (service.ports !== undefined && name !== PUBLISHING_SERVICE) {
      problems.push(`service ${name}: publishes ports; only ${PUBLISHING_SERVICE} may (BR-H4)`)
    }
    if (service.mem_limit === undefined || service.mem_limit === null) {
      problems.push(`service ${name}: no mem_limit`)
    }
    if (service.build !== undefined) problems.push(`service ${name}: builds an image; a host runs released images only`)
    const image = typeof service.image === 'string' ? service.image : ''
    if (!DIGEST_IMAGE.test(image)) {
      problems.push(`service ${name}: image ${image || '(none)'} is not pinned by a digest`)
    }
    const logging = isObject(service.logging) ? service.logging : {}
    const options = isObject(logging.options) ? logging.options : {}
    const missingLog = [
      ...(logging.driver === 'local' ? [] : ['driver: local']),
      ...LOG_OPTIONS.filter((option) => options[option] === undefined || options[option] === null),
    ]
    if (missingLog.length > 0) problems.push(`service ${name}: missing log option ${missingLog.join(', ')}`)
    if (APP_IMAGE.test(image)) {
      const value = environmentValue(service.environment, 'VEREINO_ENVIRONMENT')
      if (typeof value !== 'string' || !REQUIRED_ENVIRONMENT.test(value)) {
        problems.push(`service ${name}: VEREINO_ENVIRONMENT is not required (\${VEREINO_ENVIRONMENT:?…})`)
      }
    }
    if (name === 'redis' || image.startsWith('redis:')) {
      redisSeen = true
      const command = commandText(service.command)
      const missing = REDIS_FLAGS.filter((flag) => !command.includes(flag))
      if (missing.length > 0) problems.push(`service ${name}: Redis runs without ${missing.join(', ')}`)
    }
  }
  if (!redisSeen) problems.push('no Redis service')
  return problems
}

/**
 * The problems of one Compose file's source, each prefixed with `file`.
 * @param {string} source
 * @param {string} file
 */
export function checkComposeSource(source, file) {
  try {
    return composeProblems(parseYamlSubset(source)).map((problem) => `${file}: ${problem}`)
  } catch (error) {
    if (error instanceof YamlSubsetError) return [`${file}: ${error.message}`]
    throw error
  }
}

/** @param {string[]} argv */
export function parseArgs(argv) {
  const options = { root: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), files: [] }
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--root') {
      options.root = path.resolve(argv[index + 1] ?? '.')
      index += 1
    } else {
      options.files.push(argv[index])
    }
  }
  if (options.files.length === 0) options.files.push(DEFAULT_FILE)
  return options
}

/**
 * Checks every file and prints the result; returns the exit code.
 * @param {string[]} argv
 * @param {{ log?: (line: string) => void, error?: (line: string) => void }} [io]
 */
export function main(argv, io = {}) {
  const log = io.log ?? console.log
  const error = io.error ?? console.error
  const { root, files } = parseArgs(argv)
  const problems = []
  for (const file of files) {
    const absolute = path.resolve(root, file)
    if (!fs.existsSync(absolute)) {
      problems.push(`${file}: not found`)
      continue
    }
    problems.push(...checkComposeSource(fs.readFileSync(absolute, 'utf8'), file))
  }
  if (problems.length > 0) {
    for (const problem of problems) error(`[vps-compose] ${problem}`)
    error(`[vps-compose] ${String(problems.length)} problem(s)`)
    return 1
  }
  log(`[vps-compose] ${files.join(', ')}: every rule holds`)
  return 0
}

/* node:coverage ignore next 3 */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2))
}
