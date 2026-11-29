// Unit tests for the Compose rules of a host of Vereino's own, `scripts/vps-compose-check.mjs` (VPS spec BR-H4,
// DD-H08, DD-H17; #945).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  checkComposeSource,
  composeProblems,
  DEFAULT_FILE,
  environmentValue,
  main,
  parseArgs,
  parseScalar,
  parseYamlSubset,
  stripComment,
  YamlSubsetError,
} from '../../../../scripts/vps-compose-check.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(HERE, '../../../..')
const FIXTURES = path.join(HERE, 'fixtures/vps-compose')
const fixture = (name) => fs.readFileSync(path.join(FIXTURES, `${name}.yml`), 'utf8')
const problemsOf = (name) => checkComposeSource(fixture(name), name)

function capture() {
  const out = []
  const err = []
  return { out, err, io: { log: (line) => out.push(line), error: (line) => err.push(line) } }
}

test('deploy/vps/compose.yml keeps every rule', () => {
  const { out, err, io } = capture()
  assert.equal(main(['--root', REPO_ROOT], io), 0)
  assert.deepEqual(err, [])
  assert.match(out[0], /deploy\/vps\/compose\.yml: every rule holds/)
})

test('the valid fixture passes', () => {
  assert.deepEqual(problemsOf('valid'), [])
})

test('ports published on a non-Caddy service are reported', () => {
  assert.deepEqual(problemsOf('ports-on-redis'), [
    'ports-on-redis: service redis: publishes ports; only caddy may (BR-H4)',
  ])
})

test('a missing mem_limit is reported', () => {
  assert.deepEqual(problemsOf('no-mem-limit'), ['no-mem-limit: service worker: no mem_limit'])
})

test('an image without a digest is reported', () => {
  assert.deepEqual(problemsOf('image-tag'), [
    'image-tag: service redis: image redis:7-alpine is not pinned by a digest',
  ])
})

test('Redis without its three flags is reported', () => {
  assert.deepEqual(problemsOf('redis-flags'), [
    'redis-flags: service redis: Redis runs without --appendonly yes, --maxmemory-policy noeviction',
  ])
})

test('a missing log option is reported', () => {
  assert.deepEqual(problemsOf('no-log-option'), ['no-log-option: service app-blue: missing log option max-file'])
})

test('VEREINO_ENVIRONMENT not required is reported', () => {
  assert.deepEqual(problemsOf('environment-optional'), [
    'environment-optional: service app-blue: VEREINO_ENVIRONMENT is not required (${VEREINO_ENVIRONMENT:?…})',
  ])
})

test('composeProblems reports every rule of a bare service and a missing Redis', () => {
  assert.deepEqual(composeProblems({ services: { web: { build: '.', ports: ['1:1'], mem_limit: null } } }), [
    'service web: publishes ports; only caddy may (BR-H4)',
    'service web: no mem_limit',
    'service web: builds an image; a host runs released images only',
    'service web: image (none) is not pinned by a digest',
    'service web: missing log option driver: local, max-size, max-file',
    'no Redis service',
  ])
})

test('composeProblems covers odd shapes: no services, a scalar service, a scalar logging, a non-string command', () => {
  assert.deepEqual(composeProblems(null), ['no `services` mapping'])
  assert.deepEqual(composeProblems({ services: [] }), ['no `services` mapping'])
  const pinned = `redis:7@sha256:${'2'.repeat(64)}`
  assert.deepEqual(
    composeProblems({
      services: {
        odd: 'text',
        cache: { image: pinned, mem_limit: '1m', logging: 'local', command: 7 },
        app: {
          image: `r/vereino-app@sha256:${'3'.repeat(64)}`,
          mem_limit: '1m',
          logging: { driver: 'local', options: 'x' },
          environment: ['OTHER=1', 5],
        },
      },
    }),
    [
      'service odd: not a mapping',
      'service cache: missing log option driver: local, max-size, max-file',
      'service cache: Redis runs without --requirepass, --appendonly yes, --maxmemory-policy noeviction',
      'service app: missing log option max-size, max-file',
      'service app: VEREINO_ENVIRONMENT is not required (${VEREINO_ENVIRONMENT:?…})',
    ],
  )
})

test('composeProblems reads a Redis command written as one string', () => {
  const service = (command) => ({
    services: {
      redis: {
        image: `redis:7@sha256:${'4'.repeat(64)}`,
        mem_limit: '1m',
        logging: { driver: 'local', options: { 'max-size': '1m', 'max-file': '1' } },
        command,
      },
    },
  })
  assert.deepEqual(
    composeProblems(service('redis-server --requirepass x --appendonly yes --maxmemory-policy noeviction')),
    [],
  )
  assert.deepEqual(composeProblems(service('redis-server --requirepass x')), [
    'service redis: Redis runs without --appendonly yes, --maxmemory-policy noeviction',
  ])
})

test('environmentValue reads a mapping or a NAME=value list', () => {
  assert.equal(environmentValue({ A: 'x' }, 'A'), 'x')
  assert.equal(environmentValue({ B: 'x' }, 'A'), undefined)
  assert.equal(environmentValue(['A=1=2'], 'A'), '1=2')
  assert.equal(environmentValue(['B=1'], 'A'), undefined)
  assert.equal(environmentValue(undefined, 'A'), undefined)
})

test('stripComment drops comments outside quotes only', () => {
  assert.equal(stripComment('# whole line'), '')
  assert.equal(stripComment('key: value # note'), 'key: value')
  assert.equal(stripComment('key: "a # b" # c'), 'key: "a # b"')
  assert.equal(stripComment("key: 'a # b'"), "key: 'a # b'")
  assert.equal(stripComment('key: a#b'), 'key: a#b')
  assert.equal(stripComment('key: it"s # x'), 'key: it"s')
})

test('parseScalar reads plain, quoted, null and flow-sequence scalars', () => {
  assert.equal(parseScalar('', 1), null)
  assert.equal(parseScalar(' ~ ', 1), null)
  assert.equal(parseScalar('null', 1), null)
  assert.equal(parseScalar('"a\\"b"', 1), 'a"b')
  assert.equal(parseScalar("'it''s'", 1), "it's")
  assert.equal(parseScalar('plain text', 1), 'plain text')
  assert.deepEqual(parseScalar('[]', 1), [])
  assert.deepEqual(parseScalar('[a, "b, c", \'d\']', 1), ['a', 'b, c', 'd'])
})

test('parseScalar refuses what the subset does not support', () => {
  for (const [raw, message] of [
    ['"open', /unterminated double-quoted/],
    ['"', /unterminated double-quoted/],
    ["'open", /unterminated single-quoted/],
    ["'", /unterminated single-quoted/],
    ['[a, b', /unterminated flow sequence/],
    ['[a, [b]]', /nested flow sequences/],
    ['{a: 1}', /unsupported YAML construct/],
    ['&anchor x', /unsupported YAML construct/],
    ['*alias', /unsupported YAML construct/],
    ['|', /unsupported YAML construct/],
  ]) {
    assert.throws(
      () => parseScalar(raw, 3),
      (error) => error instanceof YamlSubsetError && error.line === 3 && message.test(error.message),
    )
  }
})

test('parseYamlSubset reads nested mappings, sequences, same-indent sequences and empty values', () => {
  const source = [
    'a:',
    '  b: 1',
    '  c:',
    '  - x',
    '  - "y"',
    '  d:',
    'e:',
    '  -',
    '    - deep',
    '  -',
    'f: [1, 2]',
    '"quoted key": v',
    '',
  ].join('\n')
  assert.deepEqual(parseYamlSubset(source), {
    a: { b: '1', c: ['x', 'y'], d: null },
    e: [['deep'], null],
    f: ['1', '2'],
    'quoted key': 'v',
  })
  assert.equal(parseYamlSubset('# only a comment\n\n'), null)
  assert.deepEqual(parseYamlSubset('- a\n- b'), ['a', 'b'])
  assert.deepEqual(parseYamlSubset('a: 1\nb:'), { a: '1', b: null })
})

test('parseYamlSubset refuses tabs, several documents, bad entries, duplicates, mappings in sequences and stray indentation', () => {
  for (const [source, message] of [
    ['a:\n\tb: 1', /line 2: tabs/],
    ['---\na: 1', /line 1: one document only/],
    ['a: 1\n...', /line 2: one document only/],
    ['a: 1\njust text', /line 2: expected "key: value"/],
    ['[a]: 1', /line 1: a key must be a plain or quoted string/],
    ['a: 1\na: 2', /line 2: duplicate key: a/],
    ['a:\n  - b: 1', /line 2: a mapping inside a sequence/],
    ['a: 1\n    b: 2', /line 2: unexpected indentation/],
  ]) {
    assert.throws(() => parseYamlSubset(source), message)
  }
})

test('checkComposeSource reports a parse error with the file and rethrows anything else', () => {
  assert.deepEqual(checkComposeSource('a:\n\tb', 'f.yml'), ['f.yml: line 2: tabs are not allowed for indentation'])
  assert.throws(() => checkComposeSource(null, 'f.yml'), TypeError)
})

test('parseArgs defaults to the repository and the stack file', () => {
  assert.deepEqual(parseArgs([]), { root: REPO_ROOT, files: [DEFAULT_FILE] })
  assert.deepEqual(parseArgs(['--root', '/x', 'a.yml', 'b.yml']), { root: '/x', files: ['a.yml', 'b.yml'] })
  assert.equal(parseArgs(['--root']).root, path.resolve('.'))
})

test('main lists each problem and a missing file, and exits 1', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vps-compose-'))
  try {
    fs.copyFileSync(path.join(FIXTURES, 'no-mem-limit.yml'), path.join(dir, 'bad.yml'))
    const { out, err, io } = capture()
    assert.equal(main(['--root', dir, 'bad.yml', 'missing.yml'], io), 1)
    assert.deepEqual(out, [])
    assert.deepEqual(err, [
      '[vps-compose] bad.yml: service worker: no mem_limit',
      '[vps-compose] missing.yml: not found',
      '[vps-compose] 2 problem(s)',
    ])
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('main prints to the console by default', (t) => {
  const log = t.mock.method(console, 'log', () => {})
  const error = t.mock.method(console, 'error', () => {})
  assert.equal(main(['--root', REPO_ROOT]), 0)
  assert.equal(main(['--root', REPO_ROOT, 'missing.yml']), 1)
  assert.equal(log.mock.callCount(), 1)
  assert.equal(error.mock.callCount(), 2)
})
