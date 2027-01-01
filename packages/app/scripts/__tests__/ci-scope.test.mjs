// Scoped integration tests on PRs (#1405): `scripts/ci-scope.mjs` against a small fixture repository.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  DEPENDENTS_DEPTH,
  FULL_LABEL,
  HEAVY_JOBS,
  MAX_SHARDS,
  SHARD_TARGET_MS,
  SMOKE_SPECS,
  UNKNOWN_SPEC_MS,
  dependentClosure,
  diTokens,
  fullReason,
  catalogueUsers,
  codeOf,
  heavyJobPaths,
  heavyJobsFor,
  jobBlock,
  namedPaths,
  wideDir,
  importSpecifiers,
  importedModule,
  isUnitTestPath,
  main,
  moduleGraph,
  moduleOfPath,
  planScope,
  readRepo,
  shardCount,
  specsReaching,
  stringLiterals,
  stripComments,
  weakKeys,
} from '../../../../scripts/ci-scope.mjs'

const M = 'packages/app/src/modules'
const T = 'packages/app/.ai/qa/tests'
const ALL = Array.from({ length: 16 }, (_, i) => i + 1)

/** A workflow with the four heavy jobs, each naming its own scripts the ways `ci.yml` does. */
const WORKFLOW = [
  'jobs:',
  '  changes:',
  '    steps:',
  '      - run: node scripts/ci-scope.mjs HEAD^1 HEAD',
  '  # image-smoke builds the image (scripts/commented.sh is only named in a comment)',
  '  image-smoke:',
  '    needs: changes',
  '    steps:',
  '      - uses: actions/setup-node@v7',
  '        with:',
  '          node-version-file: .nvmrc',
  '      - run: scripts/image-smoke.sh',
  '  vps-smoke:',
  '    steps:',
  '      - run: scripts/vps-smoke.sh',
  '  enterprise-overlay:',
  '    steps:',
  '      - run: cp -R packages/app/.ai/qa/fixtures/overlay packages/enterprise',
  '      - run: node scripts/overlay.mjs --ci',
  '      - run: yarn test:integration:vereino --filter ENT-1',
  '        working-directory: packages/app',
  '  perf:',
  '    steps:',
  '      - run: node ./packages/app/scripts/ephemeral.mjs',
].join('\n')

/** The fixture repository: `people` is used by `groups` (import), `lifts` (DI name) and `training` (route of groups). */
const FILES = {
  [`${M}/README.md`]: '# modules\n',
  [`${M}/foundation/index.ts`]: 'export const x = 1\n',
  [`${M}/people/di.ts`]: [
    "import { asValue } from 'awilix'",
    "import { PEOPLE_DIRECTORY } from './lib/tokens'",
    'export function register(container) {',
    '  container.register({',
    '    [PEOPLE_DIRECTORY]: asValue(1),',
    '    [NOT_A_CONSTANT]: asValue(2),',
    "    'people.quoted': asValue(3),",
    '    plainName: asValue(4),',
    '  })',
    '}',
  ].join('\n'),
  [`${M}/people/lib/tokens.ts`]: "export const PEOPLE_DIRECTORY = 'peopleDirectory'\n",
  [`${M}/people/i18n/en.json`]: '{ "people.title": "People" }\n',
  [`${M}/people/acl.ts`]: "export const features = [{ id: 'people.view' }]\n",
  [`${M}/people/services/departure.ts`]: "export const read = (c) => c.resolve('people.departure.lifts')\n",
  [`${M}/people/services/__tests__/departure.test.ts`]: "import '../../../groups/index'\n",
  [`${M}/people/README.md`]: '# people\n',
  [`${M}/groups/i18n/en.json`]: '{ "groups.only": "Only groups" }\n',
  [`${M}/groups/index.ts`]: "import { read } from '@/modules/people/services/departure'\nexport { read }\n",
  [`${M}/lifts/di.ts`]: [
    "import { LIFTS_DEPARTURE } from './lib/tokens'",
    'export function register(container) {',
    '  container.register({ [LIFTS_DEPARTURE]: asFunction(() => null) })',
    '}',
  ].join('\n'),
  [`${M}/lifts/lib/tokens.ts`]: "export const LIFTS_DEPARTURE = 'people.departure.lifts'\n",
  [`${M}/lifts/services/directory.ts`]: "export const directory = (c) => c.resolve('peopleDirectory')\n",
  [`${M}/training/services/page.ts`]: [
    '// people.persons.created is only a comment here',
    "const title = t('people.title')",
    "const feature = 'people.view'",
    'const url = `/api/groups/list?page=${String(1)}`',
    'const other = "/backend/groupsx"',
    "import('react')",
    "import '@/modules/'",
    "import '@/components/Shell'",
    "import '../../../../app/page'",
    "import '../../foundation'",
    "import '../../ghost/x'",
    "const site = 'http://example.org' // a comment after a URL",
  ].join('\n'),
  [`${M}/web_push/services/x.ts`]: "export const x = 'web_push.subscription'\n",
  [`${M}/example/di.ts`]: 'export function register(c) { c.register({ commandBus: asValue(null) }) }\n',
  [`${T}/playwright.config.ts`]: 'export default {}\n',
  [`${T}/people/P1.spec.ts`]: "import { person } from '../_fixtures/people'\n",
  [`${T}/people/P2.spec.ts`]: "import { test } from '@playwright/test'\n",
  [`${T}/groups/G1.spec.ts`]: "import { shared } from '../_fixtures/dir'\nimport x from '../_fixtures/missing'\n",
  [`${T}/lifts/L1.spec.ts`]: "import { person } from '../_fixtures/people.ts'\n",
  [`${T}/lifts/L2.spec.ts`]: "const label = uiText('groups.only')\n",
  [`${T}/training/T1.spec.ts`]: "import { person } from '../_fixtures/people'\n",
  [`${T}/web_push/W1.spec.ts`]: "test('x', () => {})\n",
  [`${T}/foundation/ISSUE-628-cross-club-isolation.spec.ts`]: "test('isolation', () => {})\n",
  [`${T}/journeys/J-1.spec.ts`]: "import { person } from '../_fixtures/people'\n",
  [`${T}/_fixtures/people.ts`]: "import { base } from './base'\nimport { people } from './people'\n",
  [`${T}/_fixtures/base.ts`]: 'export const base = 1\n',
  [`${T}/_fixtures/orphan.ts`]: 'export const orphan = 1\n',
  [`${T}/_fixtures/dir/index.ts`]: 'export const shared = 1\n',
  [`${T}/_fixtures/isolation/inventory/people.json`]: '{}\n',
  [`${T}/node_modules/skip.spec.ts`]: '',
  '.github/workflows/ci.yml': WORKFLOW,
  '.nvmrc': '24\n',
  'scripts/commented.sh': 'echo commented\n',
  'scripts/image-smoke.sh': [
    '# builds Dockerfile.unused and reads docs/ops/deploy.md',
    'docker build --target runner -t "$IMAGE" . 2>&1 | tee "$LOG"',
    'docker build -q -t x - < /dev/null',
    'COUNT="${#ITEMS[@]}"',
    'cp /app/scripts/ci-scope.mjs ../outside/x scripts/smoke.mjs ./docs/ops/deploy.md "$WORK"',
  ].join('\n'),
  'scripts/smoke.mjs':
    "import { helper } from './smoke-helper.mjs'\nimport fs from 'node:fs'\n// scripts/commented.sh\n",
  'scripts/smoke-helper.mjs': 'export const helper = 1\n',
  'scripts/vps-smoke.sh': [
    'docker build -q -t "$R/vault" docker/vault >/dev/null',
    'DEPLOY="$PWD/deploy/vps/bin/deploy"',
    'cd deploy/vps && ls docker node_modules/x packages/core/src .ai/guides docs/ops',
  ].join('\n'),
  'deploy/vps/bin/deploy': '#!/bin/sh\necho deploy/vps/compose.yml\n',
  'deploy/vps/compose.yml': 'services: {}\n',
  'docker/vault/Dockerfile': 'FROM vault\nCOPY docker/vault/policy.hcl /policy.hcl\n',
  'docker/vault/policy.hcl': 'path "x" {}\n',
  'docs/ops/deploy.md': '# deploy\n',
  'node_modules/x/index.js': '',
  'packages/core/src/index.ts': 'export {}\n',
  '.ai/guides/x.md': '# x\n',
  Dockerfile: 'FROM node\nCOPY package.json yarn.lock ./\n',
  '.dockerignore': 'node_modules\n',
  'package.json': '{}\n',
  'yarn.lock': '\n',
  'scripts/overlay.mjs': 'export const overlay = 1\n',
  'packages/app/scripts/ephemeral.mjs': "import { plan } from './shard-plan.mjs'\n",
  'packages/app/scripts/shard-plan.mjs': 'export const plan = 1\n',
  'packages/app/.ai/qa/fixtures/overlay/package.json': '{}\n',
  [`${T}/foundation/ENT-1-overlay.spec.ts`]: "test('overlay', () => {})\n",
  [`${T}/foundation/ENT-10-other.spec.ts`]: "test('x', () => {})\n",
  'packages/app/.ai/qa/shard-durations.json': JSON.stringify({
    '.ai/qa/tests/people/P1.spec.ts': 30 * 60_000,
    '.ai/qa/tests/groups/G1.spec.ts': 10 * 60_000,
    '.ai/qa/tests/foundation/ISSUE-628-cross-club-isolation.spec.ts': 4 * 60_000,
  }),
}

let root
let repo
before(() => {
  root = mkdtempSync(path.join(tmpdir(), 'ci-scope-'))
  for (const [file, text] of Object.entries(FILES)) {
    mkdirSync(path.join(root, path.dirname(file)), { recursive: true })
    writeFileSync(path.join(root, file), text)
  }
  repo = readRepo(root)
})
after(() => rmSync(root, { recursive: true, force: true }))

const pr = (paths, extra = {}) => planScope({ event: 'pull_request', paths, batchSize: '4', repo, ...extra })

describe('source scanning', () => {
  it('strips comments but keeps URLs in strings', () => {
    assert.equal(stripComments("a /* b */ c // d\nconst u = 'http://x'"), "a  c \nconst u = 'http://x'")
  })

  it('finds every import form and every literal', () => {
    const source = "import a from 'a'\nexport * from \"b\"\nimport 'c'\nawait import('d')\nrequire('e')"
    assert.deepEqual(importSpecifiers(source), ['a', 'b', 'c', 'd', 'e'])
    assert.deepEqual(stringLiterals("'a' \"b\" `c${d}` 'e\\'f'"), ['a', 'b', 'c${d}', "e\\'f"])
  })

  it('maps paths and imports to modules', () => {
    assert.equal(moduleOfPath(`${M}/people/di.ts`), 'people')
    assert.equal(moduleOfPath(`${M}/people`), null)
    assert.equal(moduleOfPath('packages/app/src/app/page.tsx'), null)
    assert.equal(importedModule(`${M}/groups/x.ts`, '@/modules/people/x'), 'people')
    assert.equal(importedModule(`${M}/groups/x.ts`, '@/modules/'), null)
    assert.equal(importedModule(`${M}/groups/x.ts`, '../people/x'), 'people')
    assert.equal(importedModule(`${M}/groups/lib/x.ts`, '../../people'), 'people')
    assert.equal(importedModule(`${M}/groups/x.ts`, '../../app/x'), null)
    assert.equal(importedModule(`${M}/groups/x.ts`, 'react'), null)
  })

  it('reads the DI names and the weak keys of a module', () => {
    const files = [
      { path: `${M}/people/di.ts`, source: FILES[`${M}/people/di.ts`] },
      { path: `${M}/people/lib/tokens.ts`, source: FILES[`${M}/people/lib/tokens.ts`] },
    ]
    assert.deepEqual([...diTokens(files)].sort(), ['people.quoted', 'peopleDirectory', 'plainName'])
    assert.deepEqual([...diTokens([{ path: `${M}/people/sub/di.ts`, source: '' }])], [])
    const weak = weakKeys([
      { path: `${M}/people/i18n/en.json`, source: FILES[`${M}/people/i18n/en.json`] },
      { path: `${M}/people/acl.ts`, source: FILES[`${M}/people/acl.ts`] },
      { path: `${M}/people/x.ts`, source: "id: 'people.notAFeature'" },
    ])
    assert.deepEqual([...weak].sort(), ['people.title', 'people.view'])
  })
})

describe('moduleGraph', () => {
  it('links imports, DI names, owned keys, routes and seams, never catalogue keys, features or comments', () => {
    const uses = Object.fromEntries([...repo.uses].map(([id, used]) => [id, [...used].sort()]))
    assert.deepEqual(uses, {
      example: [],
      foundation: [],
      groups: ['people'],
      lifts: ['people'],
      people: ['lifts'],
      training: ['foundation', 'groups'],
      web_push: [],
    })
  })

  it('skips files that are not source', () => {
    const modules = new Map([
      ['a', [{ path: `${M}/a/i18n/en.json`, source: '"b.key"' }]],
      ['b', []],
    ])
    assert.deepEqual([...moduleGraph(modules).get('a')], [])
  })
})

describe('catalogueUsers', () => {
  it('names the other modules whose code uses a catalogue key, never comments or the module itself', () => {
    assert.deepEqual([...repo.catalogueUsers.get('people')], ['training'])
    assert.deepEqual([...repo.catalogueUsers.get('groups')], [])
    const modules = new Map([
      [
        'a',
        [
          { path: `${M}/a/i18n/en.json`, source: '{ "a.key": "A" }' },
          { path: `${M}/a/x.ts`, source: "t('a.key')" },
        ],
      ],
      ['b', [{ path: `${M}/b/x.ts`, source: "// t('a.key')\nconst n = 1" }]],
    ])
    assert.deepEqual([...catalogueUsers(modules).get('a')], [])
  })
})

describe('dependentClosure', () => {
  const uses = new Map([
    ['a', new Set()],
    ['b', new Set(['a'])],
    ['c', new Set(['b'])],
    ['d', new Set()],
  ])
  it('runs the changed modules only by default, and follows dependents up to the given depth', () => {
    assert.equal(DEPENDENTS_DEPTH, 0)
    assert.deepEqual([...dependentClosure(new Set(['a']), uses)], ['a'])
    assert.deepEqual([...dependentClosure(new Set(['a']), uses, Infinity)].sort(), ['a', 'b', 'c'])
    assert.deepEqual([...dependentClosure(new Set(['a']), uses, 1)].sort(), ['a', 'b'])
    assert.deepEqual([...dependentClosure(new Set(), uses)], [])
  })
})

describe('specsReaching', () => {
  it('maps a helper to the specs that import it, through other helpers, and ignores data files', () => {
    const reach = (file) => [...repo.specsReaching.get(`${T}/${file}`)].sort()
    assert.deepEqual(reach('_fixtures/base.ts'), [
      `${T}/journeys/J-1.spec.ts`,
      `${T}/lifts/L1.spec.ts`,
      `${T}/people/P1.spec.ts`,
      `${T}/training/T1.spec.ts`,
    ])
    assert.deepEqual(reach('_fixtures/dir/index.ts'), [`${T}/groups/G1.spec.ts`])
    assert.deepEqual(reach('_fixtures/orphan.ts'), [])
    assert.deepEqual(reach('people/P2.spec.ts'), [`${T}/people/P2.spec.ts`])
    assert.deepEqual(reach('_fixtures/isolation/inventory/people.json'), [])
    assert.equal(repo.specsReaching.has(`${T}/node_modules/skip.spec.ts`), false)
  })

  it('reads a test file without source as one that imports nothing', () => {
    const reach = specsReaching([{ path: `${T}/a/data.json`, source: "import x from './b'" }])
    assert.deepEqual([...reach.get(`${T}/a/data.json`)], [])
  })
})

describe('fullReason', () => {
  it('maps docs, unit tests, module code of a tested module and reachable test files', () => {
    assert.equal(isUnitTestPath('packages/app/scripts/__tests__/x.test.mjs'), true)
    assert.equal(isUnitTestPath('packages/app/scripts/x.mjs'), false)
    for (const file of [
      'docs/ops/ci-runners.md',
      'packages/app/scripts/__tests__/x.test.mjs',
      `${M}/foundation/lib/__tests__/x.test.ts`,
      `${M}/groups/i18n/en.json`,
      `${M}/people/services/departure.ts`,
      `${M}/people/README.md`,
      `${T}/people/P1.spec.ts`,
      `${T}/people/deleted.spec.ts`,
      `${T}/_fixtures/base.ts`,
    ])
      assert.equal(fullReason(file, repo), null, file)
  })

  it('needs the full suite for shared modules and parts, untested modules, the harness and every other path', () => {
    const cases = {
      [`${M}/foundation/index.ts`]: 'shared module foundation',
      [`${M}/people/migrations/Migration1.ts`]: 'people/migrations/ is read across modules or by every run',
      [`${M}/people/i18n/en.json`]: 'the people catalogue is used by training',
      [`${M}/people/acl.ts`]: 'people/acl.ts is read across modules or by every run',
      [`${M}/people/setup.ts`]: 'people/setup.ts is read across modules or by every run',
      [`${M}/example/di.ts`]: 'module example has no integration tests of its own',
      [`${M}/removed/index.ts`]: 'module removed has no integration tests of its own',
      [`${T}/_fixtures/orphan.ts`]: `test harness file ${T}/_fixtures/orphan.ts`,
      [`${T}/_fixtures/isolation/inventory/people.json`]: `test harness file ${T}/_fixtures/isolation/inventory/people.json`,
      [`${T}/playwright.config.ts`]: `test harness file ${T}/playwright.config.ts`,
      [`${T}/_fixtures/gone.ts`]: `test harness file ${T}/_fixtures/gone.ts`,
      'packages/core/src/money.ts': 'shared path packages/core/src/money.ts',
      'yarn.lock': 'shared path yarn.lock',
      'package.json': 'shared path package.json',
      '.github/workflows/ci.yml': 'shared path .github/workflows/ci.yml',
      'scripts/ci-scope.mjs': 'shared path scripts/ci-scope.mjs',
      'packages/app/src/app/page.tsx': 'shared path packages/app/src/app/page.tsx',
    }
    for (const [file, reason] of Object.entries(cases)) assert.equal(fullReason(file, repo), reason, file)
  })
})

describe('heavy jobs', () => {
  it('cuts one job out of a workflow, the last one included, and nothing for an unknown job', () => {
    assert.match(jobBlock(WORKFLOW, 'image-smoke'), /^ {2}image-smoke:\n[\s\S]*scripts\/image-smoke\.sh$/)
    assert.equal(jobBlock(WORKFLOW, 'image-smoke').includes('vps-smoke'), false)
    assert.match(jobBlock(WORKFLOW, 'perf'), /ephemeral\.mjs$/)
    assert.equal(jobBlock(WORKFLOW, 'ghost'), '')
  })

  it('drops comments by file type and keeps a shell length expansion', () => {
    assert.equal(codeOf('a.mjs', "const a = 'x' // scripts/x.sh\n"), "const a = 'x' \n")
    assert.equal(codeOf('a.sh', '# scripts/x.sh\nN="${#A[@]}" # tail\n'), '\nN="${#A[@]}" \n')
  })

  it('leaves out directories that name the whole app, project memory or dependencies', () => {
    for (const dir of [
      'docker',
      'packages/app',
      'packages/core/src',
      'node_modules/x',
      'a/node_modules',
      '.ai/guides',
      'docs/ops',
    ])
      assert.equal(wideDir(dir), true, dir)
    for (const dir of ['docker/vault', 'deploy/vps', 'packages/app/.ai/qa/fixtures/overlay'])
      assert.equal(wideDir(dir), false, dir)
  })

  it('reads each job its own paths from its block and the scripts, Dockerfiles and specs it runs', () => {
    const own = (id) => {
      const { files, dirs } = repo.heavyJobPaths.get(id)
      return { files: [...files].sort(), dirs: [...dirs].sort() }
    }
    assert.deepEqual(own('image-smoke'), {
      files: [
        '.dockerignore',
        '.github/workflows/ci.yml',
        '.nvmrc',
        'Dockerfile',
        'package.json',
        'scripts/image-smoke.sh',
        'scripts/smoke-helper.mjs',
        'scripts/smoke.mjs',
        'yarn.lock',
      ],
      dirs: [],
    })
    assert.deepEqual(own('vps-smoke'), {
      files: [
        '.github/workflows/ci.yml',
        'deploy/vps/bin/deploy',
        'deploy/vps/compose.yml',
        'docker/vault/Dockerfile',
        'docker/vault/policy.hcl',
        'scripts/vps-smoke.sh',
      ],
      dirs: ['deploy/vps/', 'docker/vault/'],
    })
    assert.deepEqual(own('enterprise-overlay'), {
      files: ['.github/workflows/ci.yml', `${T}/foundation/ENT-1-overlay.spec.ts`, 'scripts/overlay.mjs'],
      dirs: ['packages/app/.ai/qa/fixtures/overlay/'],
    })
    assert.deepEqual(own('perf'), {
      files: ['.github/workflows/ci.yml', 'packages/app/scripts/ephemeral.mjs', 'packages/app/scripts/shard-plan.mjs'],
      dirs: [],
    })
  })

  it('scans a named path only once and runs the jobs whose own files or directories a PR changes', () => {
    const reads = []
    const exists = (file) => (file === 'a.sh' ? 'file' : null)
    const read = (file) => {
      reads.push(file)
      return 'a.sh a.sh'
    }
    assert.deepEqual([...namedPaths('run: a.sh', { exists, read }).files], ['a.sh'])
    assert.deepEqual(reads, ['a.sh'])
    assert.deepEqual(heavyJobsFor(['deploy/vps/x.yml', 'scripts/overlay.mjs'], repo.heavyJobPaths), [
      'vps-smoke',
      'enterprise-overlay',
    ])
    assert.deepEqual(heavyJobsFor([`${M}/people/acl.ts`], repo.heavyJobPaths), [])
  })

  it('refuses a workflow without one of the heavy jobs', () => {
    const options = { exists: () => null, read: () => '' }
    assert.throws(() => heavyJobPaths(jobBlock(WORKFLOW, 'image-smoke'), options), /has no job vps-smoke/)
    assert.equal(heavyJobPaths(WORKFLOW, options).get('perf').files.has('.github/workflows/ci.yml'), true)
  })
})

describe('shardCount', () => {
  it('gives one shard per target time, at least one and at most the full count', () => {
    assert.equal(shardCount(0), 1)
    assert.equal(shardCount(SHARD_TARGET_MS), 1)
    assert.equal(shardCount(SHARD_TARGET_MS + 1), 2)
    assert.equal(shardCount(100 * SHARD_TARGET_MS), MAX_SHARDS)
  })
})

describe('planScope', () => {
  const full = (scope, reason, heavy = HEAVY_JOBS) => {
    assert.equal(scope.code, true)
    assert.equal(scope.full, true)
    assert.equal(scope.reason, reason)
    assert.deepEqual(scope.specs, [])
    assert.deepEqual(scope.shards, ALL)
    assert.deepEqual(scope.heavy, heavy)
  }

  it('runs the full suite and every heavy job on every push: the batch and main are never scoped (safety net)', () => {
    full(planScope({ event: 'push', paths: [], batchSize: '4', repo: null }), 'push event')
    full(planScope({ event: 'push', paths: [`${M}/people/services/departure.ts`], batchSize: '4', repo }), 'push event')
    full(planScope({ event: 'merge_group', paths: ['SDLC.md'], batchSize: '4', repo }), 'merge_group event')
    assert.deepEqual(HEAVY_JOBS, ['image-smoke', 'vps-smoke', 'enterprise-overlay', 'perf'])
  })

  it('runs the full suite and every heavy job while the train merges single PRs on their own checks', () => {
    for (const batchSize of [undefined, '', '1', 'x'])
      full(pr([`${M}/web_push/services/x.ts`], { batchSize }), 'the merge train merges single PRs on their own checks')
  })

  it('runs the full suite and every heavy job for the ci-full label', () => {
    full(pr([`${M}/web_push/services/x.ts`], { labels: ['risk-low', FULL_LABEL] }), 'label ci-full')
  })

  it('runs the full suite for an empty diff, a lockfile, CI and shared code, with the heavy jobs they touch', () => {
    full(pr([]), 'empty diff')
    full(pr(['', ' ']), 'empty diff')
    full(pr(['yarn.lock']), 'shared path yarn.lock', ['image-smoke'])
    full(pr(['.github/workflows/ci.yml', `${M}/web_push/services/x.ts`]), 'shared path .github/workflows/ci.yml')
    full(pr([`${M}/foundation/index.ts`]), 'shared module foundation', [])
  })

  it('skips the heavy jobs for a docs-only PR', () => {
    const scope = pr(['SDLC.md', ' docs/a.md '])
    assert.equal(scope.code, false)
    assert.equal(scope.full, false)
    assert.deepEqual(scope.heavy, [])
  })

  it('runs the changed module and the smoke set on fewer shards, without the heavy jobs', () => {
    const scope = pr([`${M}/groups/index.ts`, `${M}/people/README.md`])
    assert.deepEqual(scope.modules, ['groups'])
    assert.deepEqual(scope.specs, [
      '.ai/qa/tests/foundation/ISSUE-628-cross-club-isolation.spec.ts',
      '.ai/qa/tests/groups/G1.spec.ts',
      '.ai/qa/tests/journeys/J-1.spec.ts',
    ])
    assert.equal(scope.ms, 10 * 60_000 + 4 * 60_000 + UNKNOWN_SPEC_MS)
    assert.deepEqual(scope.shards, [1])
    assert.equal(scope.full, false)
    assert.equal(scope.reason, null)
    assert.deepEqual(scope.heavy, [])
    assert.ok(SMOKE_SPECS.includes(scope.specs[0]))
  })

  it('runs a heavy job on a scoped PR that changes its own paths', () => {
    const scope = pr([`${M}/web_push/services/x.ts`, `${T}/foundation/ENT-1-overlay.spec.ts`])
    assert.equal(scope.full, false)
    assert.deepEqual(scope.heavy, ['enterprise-overlay'])
  })

  it('follows module dependents only when asked: a change in people reaches groups, lifts and training', () => {
    assert.deepEqual(pr([`${M}/people/services/departure.ts`]).modules, ['people'])
    const scope = pr([`${M}/people/services/departure.ts`], { depth: Infinity })
    assert.deepEqual(scope.modules, ['groups', 'lifts', 'people', 'training'])
    assert.equal(scope.specs.includes('.ai/qa/tests/web_push/W1.spec.ts'), false)
    assert.deepEqual(scope.shards, [1, 2, 3])
  })

  it('runs a catalogue change with its module and the specs that read its texts', () => {
    const scope = pr([`${M}/groups/i18n/en.json`])
    assert.deepEqual(scope.modules, ['groups'])
    assert.ok(scope.specs.includes('.ai/qa/tests/lifts/L2.spec.ts'))
    assert.equal(scope.specs.includes('.ai/qa/tests/lifts/L1.spec.ts'), false)
  })

  it('leaves unit tests out of the scope', () => {
    const scope = pr([`${M}/people/services/__tests__/departure.test.ts`, `${M}/web_push/services/x.ts`])
    assert.deepEqual(scope.modules, ['web_push'])
  })

  it('runs a module without dependents alone with the smoke set', () => {
    const scope = pr([`${M}/web_push/services/x.ts`])
    assert.deepEqual(scope.modules, ['web_push'])
    assert.deepEqual(scope.specs, [
      '.ai/qa/tests/foundation/ISSUE-628-cross-club-isolation.spec.ts',
      '.ai/qa/tests/journeys/J-1.spec.ts',
      '.ai/qa/tests/web_push/W1.spec.ts',
    ])
  })

  it('runs the specs a changed test file reaches, and nothing for a deleted spec', () => {
    const scope = pr([`${T}/_fixtures/dir/index.ts`, `${T}/people/deleted.spec.ts`])
    assert.deepEqual(scope.modules, [])
    assert.deepEqual(scope.specs, [
      '.ai/qa/tests/foundation/ISSUE-628-cross-club-isolation.spec.ts',
      '.ai/qa/tests/groups/G1.spec.ts',
      '.ai/qa/tests/journeys/J-1.spec.ts',
    ])
  })

  it('runs the full suite when the scope needs every shard anyway', () => {
    const slow = { ...repo, durations: { ...repo.durations, '.ai/qa/tests/groups/G1.spec.ts': 1000 * 60_000 } }
    full(
      planScope({ event: 'pull_request', paths: [`${M}/groups/index.ts`], batchSize: '4', repo: slow }),
      'the scope needs every shard',
      [],
    )
  })

  it('runs the full suite when the scope holds every spec anyway', () => {
    full(
      pr(
        [
          `${M}/people/services/departure.ts`,
          `${M}/web_push/services/x.ts`,
          `${T}/_fixtures/dir/index.ts`,
          `${T}/people/P2.spec.ts`,
          `${T}/foundation/ENT-1-overlay.spec.ts`,
          `${T}/foundation/ENT-10-other.spec.ts`,
        ],
        { depth: Infinity },
      ),
      'the scope holds every spec',
      ['enterprise-overlay'],
    )
  })
})

describe('main', () => {
  const git = (paths) => () => paths.join('\n')

  it('needs EVENT_NAME, and base and head on a pull_request', () => {
    assert.throws(() => main([], { env: {} }), /EVENT_NAME is not set/)
    assert.throws(() => main(['HEAD^1'], { env: { EVENT_NAME: 'pull_request' } }), /usage/)
  })

  it('writes the full suite for a push without reading the diff or the repository', () => {
    const logs = []
    const scope = main([], {
      env: { EVENT_NAME: 'push' },
      run: () => assert.fail('no git'),
      log: (line) => logs.push(line),
    })
    assert.equal(scope.full, true)
    assert.deepEqual(logs, [
      '0 changed path(s)',
      'full suite: push event',
      `heavy jobs: ${HEAVY_JOBS.join(', ')}`,
      'code=true',
      'full=true',
      'specs=[]',
      `shards=${JSON.stringify(ALL)}`,
      `heavy=${JSON.stringify(HEAVY_JOBS)}`,
    ])
  })

  it('appends a scoped plan to GITHUB_OUTPUT and reads the labels and batch size from the env', () => {
    const output = path.join(root, 'output.txt')
    const logs = []
    const env = {
      EVENT_NAME: 'pull_request',
      PR_LABELS: 'risk-low, enhancement',
      MERGE_TRAIN_BATCH_SIZE: '4',
      GITHUB_OUTPUT: output,
    }
    main(['HEAD^1', 'HEAD'], {
      env,
      root,
      run: git([`${M}/web_push/services/x.ts`, '']),
      log: (line) => logs.push(line),
    })
    assert.ok(logs.includes('scoped: modules web_push'))
    assert.ok(logs.some((line) => line.startsWith('3 spec(s), about')))
    const lines = readFileSync(output, 'utf8').trim().split('\n')
    assert.deepEqual(lines.slice(0, 2), ['code=true', 'full=false'])
    assert.equal(JSON.parse(lines[2].slice('specs='.length)).length, 3)
    assert.equal(lines[3], 'shards=[1]')
    assert.equal(lines[4], 'heavy=[]')
    assert.ok(logs.includes('heavy jobs: (none)'))
  })

  it('logs a test-only scope, a docs-only PR and the ci-full label', () => {
    const logs = []
    const log = (line) => logs.push(line)
    main(['a', 'b'], {
      env: { EVENT_NAME: 'pull_request', MERGE_TRAIN_BATCH_SIZE: '4' },
      root,
      run: git([`${T}/people/P2.spec.ts`]),
      log,
    })
    assert.ok(logs.includes('scoped: modules (none)'))
    main(['a', 'b'], { env: { EVENT_NAME: 'pull_request' }, root, run: git(['SDLC.md']), log })
    assert.ok(logs.includes('docs only: the heavy jobs skip (#777)'))
    main(['a', 'b'], {
      env: { EVENT_NAME: 'pull_request', PR_LABELS: FULL_LABEL, MERGE_TRAIN_BATCH_SIZE: '4' },
      root,
      run: git([`${M}/web_push/services/x.ts`]),
      log,
    })
    assert.ok(logs.includes('full suite: label ci-full'))
  })
})

describe('ci.yml wiring', () => {
  const ci = readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../../.github/workflows/ci.yml'),
    'utf8',
  )
  it('passes the real event, the train batch size and the scope to the shards', () => {
    assert.match(ci, /EVENT_NAME: \$\{\{ github\.event_name \}\}\n\s+GH_TOKEN/)
    assert.match(ci, /MERGE_TRAIN_BATCH_SIZE: \$\{\{ vars\.MERGE_TRAIN_BATCH_SIZE \}\}/)
    assert.match(ci, /node scripts\/ci-scope\.mjs HEAD\^1 HEAD/)
    assert.match(ci, /shard: \$\{\{ fromJSON\(needs\.changes\.outputs\.shards\) \}\}/)
    assert.match(ci, /VEREINO_SPECS: \$\{\{ needs\.changes\.outputs\.specs \}\}/)
    assert.match(ci, /\|\| PR_LABELS=ci-full/)
  })

  it('runs each heavy job from the heavy output of changes, which the script derives from the real workflow', () => {
    assert.match(ci, /heavy: \$\{\{ steps\.classify\.outputs\.heavy \}\}/)
    for (const id of HEAVY_JOBS)
      assert.match(
        jobBlock(ci, id),
        new RegExp(
          `\\n {4}needs: changes\\n {4}if: \\$\\{\\{ contains\\(fromJSON\\(needs\\.changes\\.outputs\\.heavy\\), '${id}'\\) \\}\\}\\n`,
        ),
      )
    const real = readRepo(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../..')).heavyJobPaths
    assert.ok(real.get('image-smoke').files.has('scripts/image-smoke.sh'))
    assert.ok(real.get('image-smoke').files.has('Dockerfile'))
    assert.ok(real.get('vps-smoke').files.has('scripts/vps-smoke.sh'))
    assert.ok(real.get('vps-smoke').dirs.has('deploy/vps/'))
    assert.ok(real.get('enterprise-overlay').files.has('scripts/enterprise-overlay.mjs'))
    assert.ok(real.get('enterprise-overlay').dirs.has('packages/app/.ai/qa/fixtures/enterprise-overlay/'))
    assert.ok(real.get('perf').files.has('packages/app/scripts/vereino-ephemeral.mjs'))
    for (const id of HEAVY_JOBS) {
      assert.ok(real.get(id).files.has('.github/workflows/ci.yml'), id)
      assert.equal(
        [...real.get(id).files].some((file) => file.startsWith('packages/app/src/')),
        false,
        id,
      )
    }
  })
})
