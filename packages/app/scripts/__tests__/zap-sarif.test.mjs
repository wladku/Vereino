import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { EXAMPLES, main, PLAN_FILE, plainText, summary, toSarif } from '../../../../scripts/zap-sarif.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..')
const alert = (over = {}) => ({
  alertRef: '10038-1',
  name: 'CSP header not set',
  riskcode: '2',
  confidence: '3',
  desc: '<p>First.</p><p>Second.</p>',
  solution: '<p>Set it.</p>',
  instances: [{ uri: 'https://app.example.test/login' }],
  ...over,
})
const report = (...alerts) => ({ site: [{ '@name': 'https://app.example.test', alerts }] })

test('an alert becomes one result that points at the scan plan', () => {
  const { results, tool } = toSarif(report(alert())).runs[0]
  assert.equal(results.length, 1)
  assert.equal(results[0].level, 'warning')
  assert.equal(results[0].locations[0].physicalLocation.artifactLocation.uri, PLAN_FILE)
  assert.ok(fs.existsSync(path.join(ROOT, PLAN_FILE)))
  assert.equal(tool.driver.rules[0].fullDescription.text, 'First. Second.')
  assert.equal(tool.driver.rules[0].properties['security-severity'], '5.0')
})

test('query strings and fragments never reach the finding, and pages are named once and capped', () => {
  const uris = ['/a?token=secret', '/a#secret', '/b', '/c', '/d', '/e', '/f']
  const { results } = toSarif(
    report(alert({ instances: uris.map((uri) => ({ uri: `https://app.example.test${uri}` })) })),
  ).runs[0]
  assert.doesNotMatch(results[0].message.text, /secret/)
  assert.equal(results[0].message.text.split(', ').length, EXAMPLES)
})

test('informational alerts and false positives are left out; missing texts fall back to the name', () => {
  const { results, tool } = toSarif(
    report(
      alert({ riskcode: '0' }),
      alert({ confidence: '0' }),
      alert({ riskcode: '3', desc: undefined, solution: '' }),
    ),
  ).runs[0]
  assert.deepEqual(
    results.map(({ level }) => level),
    ['error'],
  )
  assert.equal(tool.driver.rules[0].fullDescription.text, 'CSP header not set')
  assert.equal(tool.driver.rules[0].help.text, 'CSP header not set')
  assert.equal(plainText(), '')
})

test('a report without a site fails instead of looking clean', () => {
  assert.throws(() => toSarif({ site: [] }), /covers no site/)
  assert.throws(() => toSarif({}), /covers no site/)
})

test('the command writes the file and logs counts only', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zap-sarif-'))
  const [input, output] = [path.join(dir, 'zap.json'), path.join(dir, 'zap.sarif')]
  fs.writeFileSync(input, JSON.stringify(report(alert(), alert({ alertRef: '1', riskcode: '1' }))))
  const lines = []
  main([input, output], (line) => lines.push(line))
  assert.deepEqual(lines, ['ZAP findings — high: 0, medium: 1, low: 1. Details: code scanning.'])
  assert.equal(summary(JSON.parse(fs.readFileSync(output, 'utf8'))), lines[0])
  fs.rmSync(dir, { recursive: true })
  assert.throws(() => main([]), /Usage/)
})
