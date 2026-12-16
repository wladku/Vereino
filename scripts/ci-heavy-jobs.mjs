// Heavy CI jobs by path (#1408; owner decision of 2026-12-10 on #1405 / PR #1407, option 3): the `changes` job of
// `.github/workflows/ci.yml` runs this script on every event and writes one `<job>=true|false` line per heavy,
// non-required job to `$GITHUB_OUTPUT`: `image_smoke`, `vps_smoke`, `enterprise_overlay` and `perf`.
//
// - Any event but `pull_request` (a push to `main` or to a merge-train batch `merge-train/**`) runs all four, so
//   nothing reaches `main` without them: every batch runs them before the train merges it.
// - A pull request runs a job only when it changes a path the job covers (`HEAVY_JOBS`). Documentation never counts
//   (`isDocsPath` of `scripts/ci-changes.mjs`), and an empty or unreadable diff runs all four: when in doubt, run.
// The docs-only switch (`code` of `scripts/ci-changes.mjs`, #777) still applies on top of this one.
//
// Usage: EVENT_NAME=<github.event_name> node scripts/ci-heavy-jobs.mjs <base> <head>
//        (the CI job passes HEAD^1 HEAD of the PR merge commit)
import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { changedPaths, isDocsPath } from './ci-changes.mjs'

/**
 * A path pattern: a string ending in `/` matches everything below that directory, another string matches that exact
 * path, and a RegExp is tested against the whole repository path.
 * @typedef {string | RegExp} PathPattern
 */

/** The CI definition and its classifiers: a change to them runs every heavy job, so the PR shows they still work. */
const CI_ITSELF = ['.github/workflows/ci.yml', 'scripts/ci-changes.mjs', 'scripts/ci-heavy-jobs.mjs']

/** The toolchain and the dependency graph every heavy job installs. */
const DEPENDENCIES = ['package.json', 'yarn.lock', '.yarnrc.yml', '.yarn/', '.nvmrc', /^packages\/[^/]+\/package\.json$/]

/**
 * The runner image of the root `Dockerfile` and what its build and start read beyond the app sources: the build
 * context, the framework link and overlay scripts, the Next.js config, the container start and the migrations that
 * the pre-deploy step runs on an empty database.
 */
const RUNNER_IMAGE = [
  'Dockerfile',
  '.dockerignore',
  'scripts/link-framework-sources.mjs',
  'scripts/enterprise-overlay.mjs',
  'packages/app/next.config.ts',
  'packages/app/src/instrumentation.ts',
  /^packages\/app\/src\/bootstrap[^/]*\.ts$/,
  'packages/app/scripts/vereino-container-start.mjs',
  'packages/app/src/app/api/healthz/',
  /^packages\/app\/src\/modules\/[^/]+\/migrations\//,
]

/** @type {Record<string, PathPattern[]>} The paths each heavy job covers, keyed by its `$GITHUB_OUTPUT` name. */
export const HEAVY_JOBS = {
  // `scripts/image-smoke.sh`: the runner image run the way Railway runs it.
  image_smoke: [
    ...CI_ITSELF,
    ...DEPENDENCIES,
    ...RUNNER_IMAGE,
    'scripts/image-smoke.sh',
    'scripts/smoke.mjs',
    'scripts/railway-predeploy.sh',
    'scripts/railway-start.sh',
    'scripts/railway-worker.sh',
    'railway.toml',
  ],
  // `scripts/vps-smoke.sh`: the runner image, the Vault and backup images, Compose, Caddy and `vereino-deploy`.
  vps_smoke: [
    ...CI_ITSELF,
    ...DEPENDENCIES,
    ...RUNNER_IMAGE,
    'scripts/vps-smoke.sh',
    'scripts/vereino-predeploy.sh',
    'scripts/vereino-start.sh',
    'scripts/vereino-worker.sh',
    'deploy/vps/',
    'docker/vault/',
    'docker/backup/',
    /tls-ask/,
  ],
  // The fixture `@vereino/enterprise` overlaid the way the cloud build overlays the private one, then ENT-TEST-03.
  enterprise_overlay: [
    ...CI_ITSELF,
    ...DEPENDENCIES,
    'scripts/enterprise-overlay.mjs',
    'scripts/check-licenses.mjs',
    'scripts/check-forbidden-packages.mjs',
    'packages/app/.ai/qa/fixtures/enterprise-overlay/',
    /^packages\/app\/\.ai\/qa\/tests\/.*ENT-TEST-/,
    // The CLI loading the Enterprise package's modules: migrations (#1568), `@/` paths and the CLI smoke (#1629).
    'packages/app/scripts/mercato-cli.mjs',
    /^packages\/app\/scripts\/vereino-cli-/,
    'packages/app/scripts/vereino-ephemeral.mjs',
    'packages/app/scripts/check-vereino-contracts.mjs',
    'packages/app/scripts/check-route-isolation.mjs',
    'packages/app/scripts/i18n-check-hardcoded.mjs',
    'packages/app/next.config.ts',
    'packages/app/src/modules.ts',
    'packages/app/src/instrumentation.ts',
    'packages/app/src/app/globals.css',
    /^packages\/app\/src\/.*enterprise/i,
  ],
  // Lighthouse on `/login` of the ephemeral app: the app shell, the shared UI and the styles.
  perf: [
    ...CI_ITSELF,
    ...DEPENDENCIES,
    'packages/app/src/app/',
    'packages/app/src/components/',
    /^packages\/app\/src\/[^/]+$/,
    'packages/app/public/',
    'packages/app/next.config.ts',
    'packages/app/postcss.config.mjs',
    'packages/app/scripts/vereino-ephemeral.mjs',
    'packages/ui/src/',
  ],
}

/** Whether `file` matches one pattern (see `PathPattern`). */
export function matchesPattern(file, pattern) {
  if (pattern instanceof RegExp) return pattern.test(file)
  return pattern.endsWith('/') ? file.startsWith(pattern) : file === pattern
}

/**
 * For each heavy job, whether a pull request with these changed paths runs it: some non-documentation path matches
 * one of its patterns. No path at all runs every job.
 * @returns {Record<string, boolean>}
 */
export function heavyJobsFor(paths, jobs = HEAVY_JOBS) {
  const changed = paths.map((file) => file.trim()).filter(Boolean)
  const code = changed.filter((file) => !isDocsPath(file))
  return Object.fromEntries(
    Object.entries(jobs).map(([job, patterns]) => [
      job,
      changed.length === 0 || code.some((file) => patterns.some((pattern) => matchesPattern(file, pattern))),
    ]),
  )
}

/** Computes the `<job>=` lines and appends them to `outputFile` (`$GITHUB_OUTPUT`), or prints them when there is none. */
export function main(
  args,
  { event = process.env.EVENT_NAME, run = execFileSync, outputFile = process.env.GITHUB_OUTPUT, log = console.log } = {},
) {
  let result
  if (event !== 'pull_request') {
    log(`${event || 'unknown'} event: every heavy job runs`)
    result = Object.fromEntries(Object.keys(HEAVY_JOBS).map((job) => [job, true]))
  } else {
    const [base, head] = args
    if (!base || !head) throw new Error('usage: EVENT_NAME=pull_request node scripts/ci-heavy-jobs.mjs <base> <head>')
    result = heavyJobsFor(changedPaths(base, head, run))
  }
  for (const [job, runs] of Object.entries(result)) {
    log(`  ${job}: ${runs ? 'runs' : 'skipped (no covered path changed; the merge-train batch runs it)'}`)
  }
  const lines = Object.entries(result).map(([job, runs]) => `${job}=${runs}\n`).join('')
  if (outputFile) appendFileSync(outputFile, lines)
  else log(lines.trim())
  return result
}

/* node:coverage ignore next 3 */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2))
}
