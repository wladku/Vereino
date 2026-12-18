// Duration-balanced integration shards (#1009).
import assert from 'node:assert/strict'
import path from 'node:path'
import { test } from 'node:test'
import {
  DURATIONS_FILE,
  FALLBACK_FILE_MS,
  SHARD_ENV,
  SPECS_ENV,
  durationsFromReports,
  parseSpecs,
  parseShard,
  planShards,
  readDurations,
  runCli,
  shardTestMatch,
} from '../vereino-shard-plan.mjs'

const enoent = () => Object.assign(new Error('missing'), { code: 'ENOENT' })

test('parseShard accepts i/n with 1 <= i <= n only', () => {
  assert.deepEqual(parseShard('2/9'), { current: 2, total: 9 })
  assert.deepEqual(parseShard('9/9'), { current: 9, total: 9 })
  assert.equal(parseShard(undefined), null)
  assert.equal(parseShard('2-9'), null)
  assert.equal(parseShard('0/9'), null)
  assert.equal(parseShard('10/9'), null)
})

test('planShards puts the longest files first on the lightest shard and keeps the input order per shard', () => {
  const files = ['a', 'b', 'c', 'd', 'e']
  const shards = planShards(files, { a: 10, b: 40, c: 30, d: 20, e: 20 }, 2)
  assert.deepEqual(shards, [
    { ms: 60, files: ['b', 'e'] },
    { ms: 60, files: ['a', 'c', 'd'] },
  ])
})

test('planShards breaks equal weights by path, so every shard job computes the same plan', () => {
  assert.deepEqual(planShards(['y', 'x'], { x: 5, y: 5 }, 2), [
    { ms: 5, files: ['x'] },
    { ms: 5, files: ['y'] },
  ])
})

test('planShards weighs an unknown file as the mean of the known files, or the fallback when none is known', () => {
  assert.deepEqual(planShards(['new', 'old1', 'old2'], { old1: 10, old2: 30, gone: 1000 }, 2), [
    { ms: 30, files: ['old2'] },
    { ms: 30, files: ['new', 'old1'] },
  ])
  assert.deepEqual(planShards(['p', 'q'], {}, 1), [{ ms: 2 * FALLBACK_FILE_MS, files: ['p', 'q'] }])
})

test('planShards leaves a shard empty when there are fewer files than shards', () => {
  assert.deepEqual(planShards(['a'], { a: 1 }, 2), [
    { ms: 1, files: ['a'] },
    { ms: 0, files: [] },
  ])
})

test('shardTestMatch runs every file without a shard and the planned files with one', () => {
  const files = ['node_modules/pkg/x.spec.ts', 'a.spec.ts', 'b.spec.ts', '.codex/c.spec.ts']
  const durations = { 'a.spec.ts': 10, 'b.spec.ts': 20 }
  assert.equal(shardTestMatch({ files, shard: undefined, durations }), files)
  assert.equal(shardTestMatch({ files, shard: '', durations }), files)
  const ignoredRoots = ['node_modules', '.codex']
  assert.deepEqual(shardTestMatch({ files, shard: '1/2', durations, ignoredRoots }), ['b.spec.ts'])
  assert.deepEqual(shardTestMatch({ files, shard: '2/2', durations, ignoredRoots }), ['a.spec.ts'])
  // Without ignored roots every discovered file takes part in the plan.
  assert.equal(shardTestMatch({ files, shard: '1/1', durations }).length, 4)
  assert.throws(() => shardTestMatch({ files, shard: '3/2', durations }), new RegExp(`${SHARD_ENV} must be i/n`))
})

test('parseSpecs reads the scoped spec list and treats an unset, empty or [] value as the full suite (#1405)', () => {
  assert.equal(parseSpecs(undefined), null)
  assert.equal(parseSpecs(''), null)
  assert.equal(parseSpecs('  '), null)
  assert.equal(parseSpecs('[]'), null)
  assert.deepEqual(parseSpecs('["a.spec.ts","b.spec.ts"]'), ['a.spec.ts', 'b.spec.ts'])
  assert.throws(() => parseSpecs('{"a":1}'), new RegExp(`${SPECS_ENV} must be a JSON array`))
  assert.throws(() => parseSpecs('[1]'), new RegExp(`${SPECS_ENV} must be a JSON array`))
  assert.throws(() => parseSpecs('not json'), SyntaxError)
})

test('shardTestMatch narrows the files to a scoped run before it plans the shards (#1405)', () => {
  const files = ['a.spec.ts', 'b.spec.ts', 'c.spec.ts', 'd.spec.ts']
  const durations = { 'a.spec.ts': 10, 'b.spec.ts': 20, 'c.spec.ts': 30, 'd.spec.ts': 40 }
  const only = ['a.spec.ts', 'c.spec.ts', 'gone.spec.ts']
  assert.deepEqual(shardTestMatch({ files, shard: undefined, durations, only }), ['a.spec.ts', 'c.spec.ts'])
  assert.deepEqual(shardTestMatch({ files, shard: '1/2', durations, only }), ['c.spec.ts'])
  assert.deepEqual(shardTestMatch({ files, shard: '2/2', durations, only }), ['a.spec.ts'])
  assert.equal(shardTestMatch({ files, shard: '1/1', durations, only: null }).length, 4)
})

test('readDurations reads the committed table, treats a missing one as empty and rethrows anything else', () => {
  const table = readDurations()
  assert.ok(Object.keys(table).length > 0)
  assert.ok(Object.keys(table).every((file) => file.startsWith('.ai/qa/tests/') && Number.isInteger(table[file])))
  const paths = []
  assert.deepEqual(
    readDurations('/app', (file) => (paths.push(file), '{"x.spec.ts":5}')),
    { 'x.spec.ts': 5 },
  )
  assert.deepEqual(paths, [path.join('/app', DURATIONS_FILE)])
  assert.deepEqual(
    readDurations('/app', () => {
      throw enoent()
    }),
    {},
  )
  assert.throws(
    () =>
      readDurations('/app', () => {
        throw new Error('EACCES')
      }),
    /EACCES/,
  )
  assert.throws(
    () =>
      readDurations('/app', () => {
        throw null
      }),
    (error) => error === null,
  )
})

test('durationsFromReports sums every result of every test per file, retries and nested suites included', () => {
  const report1 = {
    suites: [
      {
        file: 'b.spec.ts',
        specs: [{ tests: [{ results: [{ duration: 100 }, { duration: 50.4 }] }] }],
        suites: [{ specs: [{ tests: [{ results: [{ duration: 10 }] }] }] }, {}],
      },
      { file: 'a.spec.ts', suites: [{ specs: [{ tests: [{ results: [] }] }] }] },
      { file: 'b.spec.ts', specs: [{ tests: [{ results: [{ duration: 1 }] }] }] },
    ],
  }
  const durations = durationsFromReports([report1, {}])
  assert.deepEqual(durations, { 'a.spec.ts': 0, 'b.spec.ts': 161 })
  assert.deepEqual(Object.keys(durations), ['a.spec.ts', 'b.spec.ts'])
})

test('durationsFromReports averages a file over the reports that hold it, so several runs give its mean (#1705)', () => {
  const report = (file, duration) => ({ suites: [{ file, specs: [{ tests: [{ results: [{ duration }] }] }] }] })
  const durations = durationsFromReports([
    report('a.spec.ts', 100),
    report('b.spec.ts', 40),
    report('a.spec.ts', 201),
    report('a.spec.ts', 300),
  ])
  assert.deepEqual(durations, { 'a.spec.ts': 200, 'b.spec.ts': 40 })
})

test('runCli update rewrites the durations table from the given reports', () => {
  const reports = {
    'r1.json': { suites: [{ file: 'b.spec.ts', specs: [{ tests: [{ results: [{ duration: 90_000 }] }] }] }] },
    'r2.json': { suites: [{ file: 'a.spec.ts', specs: [{ tests: [{ results: [{ duration: 30_000 }] }] }] }] },
  }
  const writes = []
  const lines = []
  const code = runCli({
    argv: ['update', 'r1.json', 'r2.json'],
    appRoot: '/app',
    readFile: (file) => JSON.stringify(reports[file]),
    writeFile: (file, text) => writes.push([file, text]),
    log: (line) => lines.push(line),
  })
  assert.equal(code, 0)
  assert.deepEqual(writes, [[path.join('/app', DURATIONS_FILE), '{\n  "a.spec.ts": 30000,\n  "b.spec.ts": 90000\n}\n']])
  assert.deepEqual(lines, [`shard-plan: 2 file(s), 2.0 min in ${DURATIONS_FILE}`])
})

test('runCli show prints the planned minutes of each shard', () => {
  const lines = []
  const code = runCli({
    argv: ['show', '2'],
    appRoot: '/app',
    readFile: () => JSON.stringify({ 'a.spec.ts': 60_000, 'b.spec.ts': 90_000, 'c.spec.ts': 30_000 }),
    log: (line) => lines.push(line),
  })
  assert.equal(code, 0)
  assert.deepEqual(lines, ['shard 1/2: 1.5 min, 1 file(s)', 'shard 2/2: 1.5 min, 2 file(s)'])
  // The committed table plans with the defaults.
  const committed = []
  assert.equal(runCli({ argv: ['show', '9'], log: (line) => committed.push(line) }), 0)
  assert.equal(committed.length, 9)
})

test('runCli prints the usage for anything else', () => {
  for (const argv of [[], ['update'], ['show'], ['show', '0'], ['plan', '2']]) {
    const errors = []
    assert.equal(runCli({ argv, error: (line) => errors.push(line) }), 1)
    assert.match(errors[0], /^usage: vereino-shard-plan\.mjs/)
  }
  const originalError = console.error
  const printed = []
  console.error = (line) => printed.push(line)
  try {
    assert.equal(runCli({ argv: [] }), 1)
  } finally {
    console.error = originalError
  }
  assert.equal(printed.length, 1)
})
