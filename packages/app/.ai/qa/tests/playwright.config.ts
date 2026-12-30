import { defineConfig } from '@playwright/test'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { discoverIntegrationSpecFiles } from '@open-mercato/cli/lib/testing/integration-discovery'
import { SHARD_ENV, SPECS_ENV, parseSpecs, readDurations, shardTestMatch } from '../../../scripts/vereino-shard-plan.mjs'

const captureScreenshots = process.env.PW_CAPTURE_SCREENSHOTS === '1'
const isGitHubActions = process.env.GITHUB_ACTIONS === 'true'
// Standalone apps generated from this template declare `"type": "module"`,
// so the CommonJS `__dirname` is undefined when Playwright loads this config
// under the Node ESM loader. Reconstruct it from `import.meta.url`.
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const projectRoot = path.resolve(__dirname, '..', '..', '..')
const qaTestResultsRoot = path.join(projectRoot, '.ai', 'qa', 'test-results')
const normalizePath = (value: string) => value.split(path.sep).join('/')
// `.ai/qa/fixtures` holds packages copied elsewhere before a run (the `enterprise-overlay` fixture ships its own specs
// under `.ai/qa/tests/<module id>/`, #2121). Playwright matches a relative `testMatch` path anywhere below `testDir`, so
// the original of a copied spec would also match the discovered app path and fail to resolve its relative imports.
const IGNORED_ROOTS = ['.claude', '.codex', '.cursor', 'node_modules', '.ai/qa/fixtures']
const STATIC_TEST_IGNORES = IGNORED_ROOTS.map((root) => `${normalizePath(path.join(projectRoot, root))}/**`)
const discoveredSpecs = discoverIntegrationSpecFiles(projectRoot, path.join(projectRoot, '.ai', 'qa', 'tests'))
// `VEREINO_SHARD=i/n` (set by `vereino-ephemeral.mjs --shard i/n`) runs only the files of shard i of a
// duration-balanced plan instead of Playwright's count-based `--shard` (#1009, `scripts/vereino-shard-plan.mjs`).
// `VEREINO_SPECS` (a JSON array set by CI for a scoped PR run, `scripts/ci-scope.mjs`, #1405) narrows the files first.
const discoveredSpecPaths = shardTestMatch({
  files: discoveredSpecs.map((entry) => entry.path),
  shard: process.env[SHARD_ENV],
  durations: readDurations(projectRoot),
  ignoredRoots: IGNORED_ROOTS,
  only: parseSpecs(process.env[SPECS_ENV]),
})
// Wall-clock cap of one Playwright run (#970): the longest CI shard ran 39.8 min on 2026-11-30, so 50 min fails a
// hung run with Playwright's own message before the build server's 60 min watchdog. An unsharded run of the whole
// suite takes hours: set PW_GLOBAL_TIMEOUT_MINUTES=0 (no cap) or a larger number for it.
const DEFAULT_GLOBAL_TIMEOUT_MINUTES = 50
const globalTimeoutMinutes = Number(process.env.PW_GLOBAL_TIMEOUT_MINUTES || DEFAULT_GLOBAL_TIMEOUT_MINUTES)
const globalTimeout =
  (Number.isFinite(globalTimeoutMinutes) && globalTimeoutMinutes >= 0
    ? globalTimeoutMinutes
    : DEFAULT_GLOBAL_TIMEOUT_MINUTES) * 60_000

const baseURL = process.env.BASE_URL || 'http://localhost:3000'
// The app is light unless the browser stored another theme choice (#1392). The suite's tests emulate a dark device to
// scan and screenshot the dark theme, so every context starts with the stored choice "System" (the platform's
// `om-theme` key) on the app's origin and keeps following the emulated scheme. A test of the default itself starts
// with empty storage (`test.use({ storageState: { cookies: [], origins: [] } })`, ISSUE-1392).
const FOLLOW_DEVICE_THEME_STORAGE = {
  cookies: [],
  origins: [{ origin: new URL(baseURL).origin, localStorage: [{ name: 'om-theme', value: 'system' }] }],
}

export default defineConfig({
  testDir: projectRoot,
  respectGitIgnore: true,
  testMatch: discoveredSpecPaths.length > 0 ? discoveredSpecPaths : ['.ai/qa/tests/__no_tests__/*.spec.ts'],
  testIgnore: [
    ...STATIC_TEST_IGNORES,
  ],
  timeout: 20_000,
  globalTimeout,
  expect: {
    timeout: 20_000,
  },
  retries: 1,
  workers: 1,
  use: {
    baseURL,
    storageState: FOLLOW_DEVICE_THEME_STORAGE,
    headless: true,
    screenshot: captureScreenshots ? 'on' : 'only-on-failure',
    trace: 'on-first-retry',
  },
  reporter: isGitHubActions
    ? [
        ['github'],
        ['list'],
        ['json', { outputFile: path.join(qaTestResultsRoot, 'results.json') }],
        ['html', { outputFolder: path.join(qaTestResultsRoot, 'html'), open: 'never' }],
      ]
    : [
        ['list'],
        ['json', { outputFile: path.join(qaTestResultsRoot, 'results.json') }],
        ['html', { outputFolder: path.join(qaTestResultsRoot, 'html'), open: 'never' }],
      ],
  outputDir: path.join(qaTestResultsRoot, 'artifacts'),
})
