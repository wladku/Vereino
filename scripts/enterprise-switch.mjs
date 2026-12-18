#!/usr/bin/env node
// The Enterprise modules a build registers, checked against the modules the overlaid package has (#1729).
//
// `packages/app/src/modules.ts` registers the private package's modules between the `enterprise-switch` markers, and the
// platform generator (`yarn generate`) fails on an id the package has no module for. This repository can register an id
// before `wladku/vereino-enterprise` has the module (the public CI generates against the fixture package
// `packages/app/.ai/qa/fixtures/enterprise-overlay/`), so an overlay image of both `main` branches then fails at
// `yarn generate` without saying why: `host_venue`, registered by #1702 on 2026-12-17 before vereino-enterprise#64.
//
// Run with the package in `packages/enterprise` (the Dockerfile does, after `COPY . .`) or in `--enterprise-dir`:
//   (no flag)         exit 1 naming every registered id whose module the package lacks; every overlay build but the
//                     Railway staging image (production must not ship without a registered module);
//   --skip-missing    removes those lines from `modules.ts`, names them in a warning and exits 0 (the Railway staging
//                     image only: build argument `ENTERPRISE_SKIP_MISSING_MODULES=true`);
//   --warn-only       writes nothing and prints one GitHub `::warning::` annotation naming them (the staging workflow,
//                     whose quiet Docker build shows no warning of its own).
// Usage: node scripts/enterprise-switch.mjs [--root <repo-root>] [--enterprise-dir <dir>] [--skip-missing | --warn-only]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Joined, not one literal: `ci-scope.mjs` follows this script from the `Dockerfile` and would make every `modules.ts`
// change an image-smoke trigger, although only the overlay build runs it (an app source is never a heavy-job path).
export const MODULES_FILE = path.posix.join('packages/app/src', 'modules.ts')
export const ENTERPRISE_DIR = 'packages/enterprise'
export const SWITCH_START = '// enterprise-switch:start'
export const SWITCH_END = '// enterprise-switch:end'

const USAGE =
  'Usage: enterprise-switch.mjs [--root <repo-root>] [--enterprise-dir <dir>] [--skip-missing | --warn-only]'
const ENTRY = /^\s*enabledModules\.push\(\{ id: '([a-z0-9_]+)', from: '@vereino\/enterprise' \}\)\s*$/

export function parseArgs(args) {
  const options = { rootDir: process.cwd(), enterpriseDir: null, mode: 'check' }
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]
    if (argument === '--skip-missing' && options.mode === 'check') options.mode = 'skip'
    else if (argument === '--warn-only' && options.mode === 'check') options.mode = 'warn'
    else if (argument === '--root' && args[index + 1]) options.rootDir = path.resolve(args[(index += 1)])
    else if (argument === '--enterprise-dir' && args[index + 1])
      options.enterpriseDir = path.resolve(args[(index += 1)])
    else throw new Error(USAGE)
  }
  options.enterpriseDir ??= path.join(options.rootDir, ENTERPRISE_DIR)
  return options
}

/** The lines of the switch block with the module id each registers (null for any other line), or null without markers. */
export function switchEntries(source) {
  const lines = source.split('\n')
  const start = lines.findIndex((line) => line.trim() === SWITCH_START)
  const end = lines.findIndex((line) => line.trim() === SWITCH_END)
  if (start < 0 || end < start) return null
  return lines
    .slice(start + 1, end)
    .map((line, offset) => ({ index: start + 1 + offset, id: ENTRY.exec(line)?.[1] ?? null }))
}

/** Whether the package has the module: its `src/modules/<id>/index.ts`, the file the generator loads. */
export function hasModule(enterpriseDir, id) {
  return fs.existsSync(path.join(enterpriseDir, 'src', 'modules', id, 'index.ts'))
}

/** `modules.ts` without the switch lines that register any of `ids`. */
export function dropModules(source, ids) {
  const drop = new Set(
    switchEntries(source)
      .filter((entry) => entry.id && ids.includes(entry.id))
      .map((entry) => entry.index),
  )
  return source
    .split('\n')
    .filter((_, index) => !drop.has(index))
    .join('\n')
}

export function main({ args, log, logError }) {
  const { rootDir, enterpriseDir, mode } = parseArgs(args)
  const modulesPath = path.join(rootDir, MODULES_FILE)
  const source = fs.readFileSync(modulesPath, 'utf8')
  const entries = switchEntries(source)
  if (!entries) {
    logError(`${MODULES_FILE} has no ${SWITCH_START} … ${SWITCH_END} block`)
    return 1
  }
  if (!fs.existsSync(path.join(enterpriseDir, 'package.json'))) {
    logError(`no Enterprise package in ${enterpriseDir}`)
    return 1
  }
  const missing = entries.filter((entry) => entry.id && !hasModule(enterpriseDir, entry.id)).map((entry) => entry.id)
  if (missing.length === 0) {
    log(`Every Enterprise module ${MODULES_FILE} registers is in the package.`)
    return 0
  }
  const names = missing.join(', ')
  if (mode === 'warn') {
    log(
      `::warning title=Enterprise modules left out::This Enterprise commit has no module ${names}, which ${MODULES_FILE} registers: the staging image is built without it (#1729).`,
    )
    return 0
  }
  if (mode === 'skip') {
    fs.writeFileSync(modulesPath, dropModules(source, missing))
    log(
      `Warning: built without the Enterprise module(s) ${names}: ${MODULES_FILE} registers them, the package does not have them yet (#1729).`,
    )
    return 0
  }
  logError(
    `The Enterprise package has no module ${names}, which ${MODULES_FILE} registers, so \`yarn generate\` would fail.`,
  )
  logError(
    'Build with an Enterprise commit that has it, or (Railway staging image only) with ENTERPRISE_SKIP_MISSING_MODULES=true (#1729).',
  )
  return 1
}

/* node:coverage ignore next 9 */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main({ args: process.argv.slice(2), log: console.log, logError: console.error })
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
