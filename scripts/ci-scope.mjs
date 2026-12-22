// Scoped integration tests on PRs (#1405; SDLC.md "Validation gate"). The `changes` job of `.github/workflows/ci.yml`
// runs this script on every event and writes to `$GITHUB_OUTPUT`:
//   code=true|false   whether anything but documentation changed (`scripts/ci-changes.mjs`, #777)
//   full=true|false   whether the whole integration suite runs
//   specs=<JSON>      the spec files a scoped run runs (relative to `packages/app`), `[]` for the full suite
//   shards=<JSON>     the shard numbers of the `integration-shard` matrix, e.g. `[1,2,3,4,5,6,7,8,9,10,11,12]` or `[1]`
//   heavy=<JSON>      the heavy jobs that run (`HEAVY_JOBS`): all of them on a push, on a PR only those whose own
//                     paths it changes (`heavyJobPaths`), all for `ci-full` or while the train merges single PRs
//
// The full suite runs for a `push` (to `main` and to `merge-train/**`: every batch and every commit on `main`), while
// the merge train merges one PR at a time (`MERGE_TRAIN_BATCH_SIZE` below 2: it merges on the PR's own checks), for a
// PR labelled `ci-full`, and for every changed path the scope cannot map (`fullReason`): shared code, config, the test
// harness, migrations, catalogues other modules use, an empty diff. Otherwise a PR runs the integration tests of the
// modules it changes (and their dependents up to `DEPENDENTS_DEPTH` steps of `moduleGraph`: none since PR #1407), the specs
// its changed test files or catalogues reach, and the fixed smoke set (`SMOKE_SPECS`). Nothing merges on a scoped run alone: the batch the train builds on top of `main`
// runs the full suite before any PR in it merges (`merge-train/verified`).
//
// Usage: node scripts/ci-scope.mjs <base> <head>
// Env:   EVENT_NAME (`pull_request` scopes; anything else is full), PR_LABELS (comma-separated, read live by the job),
//        MERGE_TRAIN_BATCH_SIZE (the repository variable), GITHUB_OUTPUT.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { changedPaths, codeChanged, isDocsPath } from './ci-changes.mjs'
import { parseBatchSize } from './merge-train-plan.mjs'

export const APP_DIR = 'packages/app'
export const MODULES_DIR = 'packages/app/src/modules'
/** The integration tests, relative to the repository root; specs are named relative to `APP_DIR` (`.ai/qa/tests/…`). */
export const TESTS_DIR = 'packages/app/.ai/qa/tests'
export const DURATIONS_FILE = 'packages/app/.ai/qa/shard-durations.json'
/** The label that forces the full suite on a PR. */
export const FULL_LABEL = 'ci-full'
/** Modules every other module builds on: a change there runs everything. */
export const SHARED_MODULES = ['foundation']
/**
 * Parts of a module every test run applies or other modules read by key: a change there runs everything. A module's
 * catalogue (`i18n/`) counts only when another module's code uses one of its keys (`catalogueUsers`).
 */
export const SHARED_MODULE_PARTS = ['migrations/', 'acl.ts', 'setup.ts']
/**
 * The smoke set every scoped run adds: sign-in (API and page), the member shell's switchers and the club switch, the
 * cross-club isolation probe, the club job sweep that alone notices a new job key (AGENTS.md), and the journeys, which
 * cross most modules.
 */
export const SMOKE_SPECS = [
  '.ai/qa/tests/platform/ENG-TEST-05-runner-smoke.spec.ts',
  '.ai/qa/tests/platform/ENG-TEST-16-login-accessibility.spec.ts',
  '.ai/qa/tests/foundation/TEST-F11-member-shell-switchers.spec.ts',
  '.ai/qa/tests/account_links/TEST-GA02-switch-clubs.spec.ts',
  '.ai/qa/tests/foundation/ISSUE-628-cross-club-isolation.spec.ts',
  '.ai/qa/tests/foundation/ISSUE-629-retire-club-schedules.spec.ts',
]
export const SMOKE_DIRS = ['.ai/qa/tests/journeys/']
/** Test time per shard a scoped run aims at, and the most shards any run uses (the full suite's count). */
export const SHARD_TARGET_MS = 20 * 60_000
export const MAX_SHARDS = 12
/** Weight of a spec the durations table does not know yet. */
export const UNKNOWN_SPEC_MS = 60_000

const SOURCE_FILE = /\.(?:ts|tsx|mts|mjs|js|jsx)$/
const SPEC_FILE = /\.spec\.ts$/

/** The source without block and line comments; enough to keep prose out of the string scan. */
export function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1')
}

/** The specifiers of the static, dynamic and re-export imports and the `require` calls in a source. */
export function importSpecifiers(source) {
  const out = []
  for (const match of source.matchAll(/(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)['"]([^'"]+)['"]/g))
    out.push(match[1])
  return out
}

/** The contents of the string and template literals of a source (template expressions included as text). */
export function stringLiterals(source) {
  const out = []
  for (const match of source.matchAll(/'((?:\\.|[^'\\\n])*)'|"((?:\\.|[^"\\\n])*)"|`((?:\\.|[^`\\])*)`/g))
    out.push(match[1] ?? match[2] ?? match[3])
  return out
}

/** Whether a path is a unit test (`__tests__/`): the `gate` runs it, the integration suite never reads it. */
export function isUnitTestPath(file) {
  return file.includes('/__tests__/')
}

/** The module a repository path belongs to (`packages/app/src/modules/<id>/…`), or null. */
export function moduleOfPath(file) {
  if (!file.startsWith(`${MODULES_DIR}/`)) return null
  const [id, ...rest] = file.slice(MODULES_DIR.length + 1).split('/')
  return rest.length ? id : null
}

/** The module an import specifier of `file` lands in, or null (`@/modules/<id>` or a relative path). */
export function importedModule(file, specifier) {
  if (specifier.startsWith('@/modules/')) return specifier.split('/')[2] || null
  if (!specifier.startsWith('.')) return null
  const target = path.posix.join(path.posix.dirname(file), specifier)
  return moduleOfPath(target) ?? moduleOfPath(`${target}/index.ts`)
}

/**
 * The DI names a module registers: the keys of its `di.ts` `container.register({ … })` calls — `[CONST]` keys
 * resolved through the `const CONST = '<name>'` declarations of the module's files, quoted keys and plain keys.
 */
export function diTokens(files) {
  const di = files.find((file) => file.path.endsWith('/di.ts') && file.path.split('/').length === 6)
  if (!di) return new Set()
  const constants = new Map()
  for (const file of files)
    for (const match of file.source.matchAll(/\bconst\s+([A-Z][A-Z0-9_]*)\s*=\s*['"]([^'"]+)['"]/g))
      constants.set(match[1], match[2])
  const tokens = new Set()
  const source = stripComments(di.source)
  for (const match of source.matchAll(/\[([A-Z][A-Z0-9_]*)\]\s*:\s*as(?:Function|Value|Class)\b/g))
    if (constants.has(match[1])) tokens.add(constants.get(match[1]))
  for (const match of source.matchAll(/(?:['"]([^'"]+)['"]|\b([A-Za-z_$][\w$]*))\s*:\s*as(?:Function|Value|Class)\b/g))
    tokens.add(match[1] ?? match[2])
  return tokens
}

/** The keys a module's literal may name without depending on that module's code: its catalogue keys and features. */
export function weakKeys(files) {
  const keys = new Set()
  for (const file of files) {
    if (/\/i18n\/[^/]+\.json$/.test(file.path)) for (const key of Object.keys(JSON.parse(file.source))) keys.add(key)
    if (file.path.endsWith('/acl.ts'))
      for (const match of file.source.matchAll(/\bid:\s*['"]([^'"]+)['"]/g)) keys.add(match[1])
  }
  return keys
}

/**
 * Which module uses which: `uses.get(b)` holds every module `a` that module `b` depends on, through
 *   - an import into `a` (`@/modules/a/…` or a relative path),
 *   - a DI name `a` registers (`diTokens`),
 *   - a key `a` owns: a literal starting with `a.` or `a:` (event ids, entity ids, DI tokens, spot ids, contributor
 *     keys) that is no catalogue key or feature of `a` (`weakKeys`: a change there runs everything anyway),
 *   - `a`'s API or backend pages (`/api/a/`, `/backend/a`).
 * A DI name `b` registers under `a`'s prefix (`people.departure.b`) is a seam `a` calls, so `a` uses `b` as well.
 * `modules` maps a module id to its files `{ path, source }` (repository paths).
 */
export function moduleGraph(modules) {
  const ids = [...modules.keys()]
  const info = new Map(
    ids.map((id) => [id, { tokens: diTokens(modules.get(id)), weak: weakKeys(modules.get(id)) }]),
  )
  const uses = new Map(ids.map((id) => [id, new Set()]))
  const link = (user, used) => {
    if (user !== used && modules.has(used)) uses.get(user).add(used)
  }
  for (const b of ids) {
    for (const file of modules.get(b)) {
      if (!SOURCE_FILE.test(file.path)) continue
      const source = stripComments(file.source)
      for (const specifier of importSpecifiers(source)) link(b, importedModule(file.path, specifier))
      for (const literal of stringLiterals(source)) {
        for (const a of ids) {
          if (a === b) continue
          const { tokens, weak } = info.get(a)
          const keyed = (literal.startsWith(`${a}.`) || literal.startsWith(`${a}:`)) && !weak.has(literal)
          const routed = literal.includes(`/api/${a}/`) || new RegExp(`/backend/${a}(?![\\w])`).test(literal)
          if (keyed || routed || tokens.has(literal)) link(b, a)
          if (literal.startsWith(`${a}.`) && info.get(b).tokens.has(literal)) link(a, b)
        }
      }
    }
  }
  return uses
}

/** For each module, the other modules whose code names one of its catalogue keys. */
export function catalogueUsers(modules) {
  const keys = new Map()
  for (const [id, files] of modules) {
    const own = new Set()
    for (const file of files)
      if (/\/i18n\/[^/]+\.json$/.test(file.path)) for (const key of Object.keys(JSON.parse(file.source))) own.add(key)
    keys.set(id, own)
  }
  const users = new Map([...modules.keys()].map((id) => [id, new Set()]))
  for (const [b, files] of modules) {
    for (const file of files) {
      if (!SOURCE_FILE.test(file.path)) continue
      for (const literal of stringLiterals(stripComments(file.source)))
        for (const [a, own] of keys) if (a !== b && own.has(literal)) users.get(a).add(b)
    }
  }
  return users
}

/**
 * How many steps of dependents a scoped run follows: `0` runs the changed modules only (with the smoke set), as Open
 * Mercato does; breaks between modules are caught by the full suite on the batch before anything merges (owner decision
 * on PR #1407, 2026-12-10). `Infinity` would follow every module that depends on a changed one, directly or through
 * others; on 2026-12-10 that closure was the whole app for every tested module except `web_push`, because the modules
 * reach one another through `people`, `club_core` and the contributor seams.
 */
export const DEPENDENTS_DEPTH = 0

/** `changed` and the modules that depend on one of them, up to `depth` steps away. */
export function dependentClosure(changed, uses, depth = DEPENDENTS_DEPTH) {
  const out = new Set(changed)
  for (let step = 0, grew = true; grew && step < depth; step++) {
    grew = false
    const reached = [...out]
    for (const [user, used] of uses)
      if (!out.has(user) && [...used].some((id) => reached.includes(id))) {
        out.add(user)
        grew = true
      }
  }
  return out
}

/** For each test file (repository path), the spec files that import it, directly or through other test files. */
export function specsReaching(testFiles) {
  const importers = new Map(testFiles.map((file) => [file.path, new Set()]))
  for (const file of testFiles) {
    if (!SOURCE_FILE.test(file.path)) continue
    for (const specifier of importSpecifiers(stripComments(file.source))) {
      if (!specifier.startsWith('.')) continue
      const base = path.posix.join(path.posix.dirname(file.path), specifier)
      const target = [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find((candidate) => importers.has(candidate))
      if (target) importers.get(target).add(file.path)
    }
  }
  const reach = new Map()
  for (const file of testFiles) {
    const specs = new Set()
    const seen = new Set([file.path])
    const queue = [file.path]
    while (queue.length) {
      const current = queue.shift()
      if (SPEC_FILE.test(current)) specs.add(current)
      for (const importer of importers.get(current)) {
        if (seen.has(importer)) continue
        seen.add(importer)
        queue.push(importer)
      }
    }
    reach.set(file.path, specs)
  }
  return reach
}

/** A spec path relative to `APP_DIR`, as Playwright and the durations table name it. */
export function appRelative(file) {
  return file.slice(APP_DIR.length + 1)
}

/**
 * Why a changed path needs the full suite, or null when the scope maps it. `repo` is `readRepo`'s answer. Docs never
 * need it. A module path maps unless the module is shared, has no tests of its own or the path is a shared part; a test
 * path maps when it is a spec or a helper some spec imports.
 */
export function fullReason(file, repo) {
  if (isDocsPath(file) || isUnitTestPath(file)) return null
  const id = moduleOfPath(file)
  if (id) {
    if (SHARED_MODULES.includes(id)) return `shared module ${id}`
    const rest = file.slice(`${MODULES_DIR}/${id}/`.length)
    const part = SHARED_MODULE_PARTS.find((prefix) => rest === prefix || rest.startsWith(prefix))
    if (part) return `${id}/${part} is read across modules or by every run`
    const users = [...(repo.catalogueUsers.get(id) ?? [])].sort()
    if (rest.startsWith('i18n/') && users.length) return `the ${id} catalogue is used by ${users.join(', ')}`
    if (!repo.testedModules.has(id)) return `module ${id} has no integration tests of its own`
    return null
  }
  if (file.startsWith(`${TESTS_DIR}/`)) {
    if (SPEC_FILE.test(file)) return null
    if (repo.specsReaching.get(file)?.size) return null
    return `test harness file ${file}`
  }
  return `shared path ${file}`
}

/**
 * The heavy jobs of `ci.yml` that are no required check (owner decision on PR #1407, 2026-12-10): every `push` (each
 * batch on `merge-train/**`, each commit on `main`) runs them; a PR runs one only when it changes that job's own paths
 * (`heavyJobPaths`), and runs all of them for the `ci-full` label or while the train merges single PRs on their own
 * checks (no batch runs them before such a merge).
 */
export const HEAVY_JOBS = ['image-smoke', 'vps-smoke', 'enterprise-overlay', 'perf']
export const WORKFLOW_FILE = '.github/workflows/ci.yml'

/** The lines of job `id` of a workflow, from `  <id>:` to the next job (two-space key) or the end; '' when absent. */
export function jobBlock(workflow, id) {
  const lines = workflow.split('\n')
  const start = lines.indexOf(`  ${id}:`)
  if (start < 0) return ''
  const end = lines.findIndex((line, index) => index > start && /^ {2}[\w-]+:\s*$/.test(line))
  return lines.slice(start, end < 0 ? undefined : end).join('\n')
}

const SCANNED_FILE = /(?:\.(?:sh|mjs|cjs|js|ts)|(?:^|\/)Dockerfile|\/bin\/[\w.-]+)$/

/** A source without its comments: line and block comments in JavaScript and TypeScript, `#` lines and tails elsewhere. */
export function codeOf(file, source) {
  if (/\.(?:mjs|cjs|js|ts)$/.test(file)) return stripComments(source)
  return source.replace(/(^|\s)#.*$/gm, '$1')
}

/**
 * Whether a directory a job names is too wide to be its own: one without a `/` (`docker`, `scripts`), anything inside
 * a workspace (`packages/…`: the app's code, which the PR's integration tests cover) except the test fixtures under
 * `.ai/qa/fixtures/`, project memory (`.ai/`), `docs/` and `node_modules`.
 */
export function wideDir(dir) {
  if (!dir.includes('/') || dir.split('/').includes('node_modules')) return true
  if (dir.startsWith('.ai/') || dir.startsWith('docs/')) return true
  return dir.startsWith('packages/') && !dir.includes('/.ai/qa/fixtures/')
}

/**
 * The repository paths a job's text names, followed through the files it runs. `text` is the job block; `exists(p)`
 * answers `'file'`, `'dir'` or null for a repository path; `read(p)` returns a file's text. Comments, documentation
 * and absolute (container) paths are left out. A path counts when it names an existing file, or a directory that is not
 * `wideDir`; `docker build … <context>` adds the context's `Dockerfile` and `.dockerignore`, `--filter <ID>` the spec
 * `<ID>-*.spec.ts`, and every named script or Dockerfile is read for the paths it names in turn (its relative imports
 * included). Returns `{ files, dirs }` (dirs end in `/`).
 */
export function namedPaths(text, { exists, read, specs = [] }) {
  const files = new Set()
  const dirs = new Set()
  const queue = [{ text, from: WORKFLOW_FILE }]
  const add = (candidate) => {
    if (candidate.startsWith('/')) return
    const file = path.posix.normalize(candidate).replace(/\/$/, '')
    if (file === '.' || file.startsWith('..') || isDocsPath(file)) return
    const kind = exists(file)
    if (kind === 'file' && !files.has(file)) {
      files.add(file)
      if (SCANNED_FILE.test(file)) queue.push({ text: read(file), from: file })
    } else if (kind === 'dir' && !wideDir(file)) dirs.add(`${file}/`)
  }
  while (queue.length) {
    const next = queue.shift()
    const from = next.from
    const source = codeOf(from, next.text)
    for (const token of source.split(/[^\w./@-]+/)) {
      const clean = token.replace(/[.]+$/, '')
      // A bare word names a root file only with a dot (`yarn.lock`, `.nvmrc`); `docker build` adds the `Dockerfile`.
      if (clean.includes('/') || /^\.?[\w-]*\.[\w.-]+$/.test(clean)) add(clean)
      // `$PWD/deploy/…`, `$ROOT/scripts/…`: the path after a shell variable.
      if (/^[A-Z_][A-Z0-9_]*\//.test(clean)) add(clean.slice(clean.indexOf('/') + 1))
    }
    if (/\.(?:mjs|cjs|js|ts)$/.test(from))
      for (const specifier of importSpecifiers(source))
        if (specifier.startsWith('.')) add(path.posix.join(path.posix.dirname(from), specifier))
    for (const match of source.matchAll(/docker build\b[^\n]*?\s(\S+)[ \t]*(?:\d?[<>|&]|$)/gm)) {
      if (match[1] === '-') continue
      add(path.posix.join(match[1], 'Dockerfile'))
      add(path.posix.join(match[1], '.dockerignore'))
    }
    for (const match of source.matchAll(/--filter\s+([\w-]+)/g))
      for (const spec of specs) if (path.posix.basename(spec).startsWith(`${match[1]}-`)) add(spec)
  }
  return { files, dirs }
}

/** For each heavy job, its own paths (`namedPaths` of its block in the workflow, plus the workflow file itself). */
export function heavyJobPaths(workflow, options) {
  const out = new Map()
  for (const id of HEAVY_JOBS) {
    const block = jobBlock(workflow, id)
    if (!block) throw new Error(`ci-scope: ${WORKFLOW_FILE} has no job ${id}`)
    const own = namedPaths(block, options)
    own.files.add(WORKFLOW_FILE)
    out.set(id, own)
  }
  return out
}

/** The heavy jobs whose own paths (`heavyJobPaths`) one of `changed` touches, in `HEAVY_JOBS` order. */
export function heavyJobsFor(changed, jobPaths) {
  return HEAVY_JOBS.filter((id) => {
    const { files, dirs } = jobPaths.get(id)
    return changed.some((file) => files.has(file) || [...dirs].some((dir) => file.startsWith(dir)))
  })
}

/** Shards for `ms` of test time: one per `SHARD_TARGET_MS`, at least one, at most `MAX_SHARDS`. */
export function shardCount(ms) {
  return Math.min(MAX_SHARDS, Math.max(1, Math.ceil(ms / SHARD_TARGET_MS)))
}

const range = (count) => Array.from({ length: count }, (_, index) => index + 1)

/**
 * The scope of one CI run: `{ code, full, reason, modules, specs, ms, shards, heavy }` (`heavy`: the `HEAVY_JOBS`
 * that run). `paths` are the changed paths (a push
 * passes none), `labels` the PR's labels, `batchSize` the train's `MERGE_TRAIN_BATCH_SIZE`, `repo` `readRepo`'s answer,
 * `depth` how far dependents are followed (`DEPENDENTS_DEPTH`).
 */
export function planScope({ event, paths, labels = [], batchSize, repo, depth = DEPENDENTS_DEPTH }) {
  const fullRun = (reason, heavy = HEAVY_JOBS) => ({
    code: true,
    full: true,
    reason,
    modules: [],
    specs: [],
    ms: 0,
    shards: range(MAX_SHARDS),
    heavy: [...heavy],
  })
  if (event !== 'pull_request') return fullRun(`${event} event`)
  const changed = paths.map((file) => file.trim()).filter(Boolean)
  if (!changed.length) return fullRun('empty diff')
  if (!codeChanged(changed)) return { ...fullRun('docs only'), code: false, full: false, shards: [], heavy: [] }
  if (labels.includes(FULL_LABEL)) return fullRun(`label ${FULL_LABEL}`)
  if (parseBatchSize(batchSize) < 2) return fullRun('the merge train merges single PRs on their own checks')
  const heavy = heavyJobsFor(changed, repo.heavyJobPaths)
  for (const file of changed) {
    const reason = fullReason(file, repo)
    if (reason) return fullRun(reason, heavy)
  }
  const mapped = changed.filter((file) => !isDocsPath(file) && !isUnitTestPath(file))
  const changedModules = new Set(mapped.map(moduleOfPath).filter(Boolean))
  // A spec of another module may read a changed catalogue's texts (`uiText('<module>.…')`).
  const catalogues = new Set(mapped.filter((file) => /\/i18n\//.test(file)).map(moduleOfPath))
  const modules = dependentClosure(changedModules, repo.uses, depth)
  const specs = new Set()
  for (const spec of repo.specs) {
    const id = spec.slice(TESTS_DIR.length + 1).split('/')[0]
    if (modules.has(id) || SMOKE_SPECS.includes(appRelative(spec)) || SMOKE_DIRS.some((dir) => appRelative(spec).startsWith(dir)))
      specs.add(spec)
  }
  for (const [spec, source] of repo.specSources)
    if ([...catalogues].some((id) => [`'${id}.`, `"${id}.`, `\`${id}.`].some((key) => source.includes(key)))) specs.add(spec)
  for (const file of changed) {
    if (!file.startsWith(`${TESTS_DIR}/`)) continue
    for (const spec of repo.specsReaching.get(file) ?? []) specs.add(spec)
  }
  const list = [...specs].filter((spec) => repo.specs.includes(spec)).map(appRelative).sort()
  if (list.length >= repo.specs.length) return fullRun('the scope holds every spec', heavy)
  const ms = list.reduce((sum, spec) => sum + (repo.durations[spec] ?? UNKNOWN_SPEC_MS), 0)
  if (shardCount(ms) >= MAX_SHARDS) return fullRun('the scope needs every shard', heavy)
  const shards = range(shardCount(ms))
  return { code: true, full: false, reason: null, modules: [...modules].sort(), specs: list, ms, shards, heavy }
}

function walk(dir, fsImpl) {
  const out = []
  for (const entry of fsImpl.readdirSync(dir, { withFileTypes: true })) {
    const full = path.posix.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== '__tests__') out.push(...walk(full, fsImpl))
    } else out.push(full)
  }
  return out
}

/**
 * Reads what the scope needs from the checkout at `root`: the module graph (`uses`), `catalogueUsers`, the source of
 * every spec (`specSources`), the modules with tests of their own (`testedModules`), every spec (`specs`, repository
 * paths), `specsReaching` of the test files, the per-spec `durations` (keyed relative to `APP_DIR`) and the
 * `heavyJobPaths` of the workflow.
 */
export function readRepo(root, fsImpl = fs) {
  const read = (file) => fsImpl.readFileSync(path.posix.join(root, file), 'utf8')
  const relative = (file) => path.posix.relative(root, file)
  const modules = new Map()
  for (const entry of fsImpl.readdirSync(path.posix.join(root, MODULES_DIR), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const files = walk(path.posix.join(root, MODULES_DIR, entry.name), fsImpl)
      .map(relative)
      .filter((file) => SOURCE_FILE.test(file) || /\/i18n\/[^/]+\.json$/.test(file))
      .map((file) => ({ path: file, source: read(file) }))
    modules.set(entry.name, files)
  }
  const testFiles = walk(path.posix.join(root, TESTS_DIR), fsImpl)
    .map(relative)
    .map((file) => ({ path: file, source: SOURCE_FILE.test(file) ? read(file) : '' }))
  const specs = testFiles.map((file) => file.path).filter((file) => SPEC_FILE.test(file))
  const exists = (file) => {
    try {
      return fsImpl.statSync(path.posix.join(root, file)).isDirectory() ? 'dir' : 'file'
    } catch {
      return null
    }
  }
  const testedModules = new Set(specs.map((spec) => spec.slice(TESTS_DIR.length + 1).split('/')[0]).filter((id) => modules.has(id)))
  return {
    uses: moduleGraph(modules),
    catalogueUsers: catalogueUsers(modules),
    specSources: new Map(testFiles.filter((file) => SPEC_FILE.test(file.path)).map((file) => [file.path, file.source])),
    testedModules,
    specs,
    specsReaching: specsReaching(testFiles),
    durations: JSON.parse(read(DURATIONS_FILE)),
    heavyJobPaths: heavyJobPaths(read(WORKFLOW_FILE), { exists, read, specs }),
  }
}

/** Computes the scope, prints why, and appends the outputs to `outputFile` (`$GITHUB_OUTPUT`) or prints them. */
export function main(
  args,
  {
    env = process.env,
    root = '.',
    run = execFileSync,
    fsImpl = fs,
    outputFile = env.GITHUB_OUTPUT,
    log = console.log,
  } = {},
) {
  const event = env.EVENT_NAME
  if (!event) throw new Error('ci-scope: EVENT_NAME is not set')
  let paths = []
  if (event === 'pull_request') {
    const [base, head] = args
    if (!base || !head) throw new Error('usage: node scripts/ci-scope.mjs <base> <head>')
    paths = changedPaths(base, head, run).filter(Boolean)
  }
  const labels = String(env.PR_LABELS ?? '').split(',').map((label) => label.trim()).filter(Boolean)
  const repo = event === 'pull_request' ? readRepo(root, fsImpl) : null
  const scope = planScope({ event, paths, labels, batchSize: env.MERGE_TRAIN_BATCH_SIZE, repo })
  log(`${paths.length} changed path(s)`)
  for (const file of paths) log(`  ${file}`)
  if (!scope.code) log('docs only: the heavy jobs skip (#777)')
  else if (scope.full) log(`full suite: ${scope.reason}`)
  else {
    log(`scoped: modules ${scope.modules.join(', ') || '(none)'}`)
    log(`${scope.specs.length} spec(s), about ${(scope.ms / 60_000).toFixed(1)} min of tests on ${scope.shards.length} shard(s)`)
    for (const spec of scope.specs) log(`  ${spec}`)
  }
  log(`heavy jobs: ${scope.heavy.join(', ') || '(none)'}`)
  const lines = [
    `code=${scope.code}`,
    `full=${scope.full}`,
    `specs=${JSON.stringify(scope.specs)}`,
    `shards=${JSON.stringify(scope.shards)}`,
    `heavy=${JSON.stringify(scope.heavy)}`,
  ]
  if (outputFile) fsImpl.appendFileSync(outputFile, `${lines.join('\n')}\n`)
  else for (const line of lines) log(line)
  return scope
}

/* node:coverage ignore next 3 */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2))
}
