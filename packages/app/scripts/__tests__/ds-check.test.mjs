// `ds:check`: the colour-named status token `--status-pink-*` is outside `docs/ux-concept/tokens.md`, so Vereino code
// may not use it (#495); the semantic status tokens stay allowed and a comment that names the token is no finding.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { scanDesignSystem } from '../ds-check.mjs'

const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-ds-check-'))
after(() => fs.rmSync(fixtureRoot, { recursive: true, force: true }))

// An app root holding one source file under src/.
function scanApp(name, source) {
  const root = path.join(fixtureRoot, name)
  fs.mkdirSync(path.join(root, 'src'), { recursive: true })
  fs.writeFileSync(path.join(root, 'src', 'Swatch.tsx'), source)
  return scanDesignSystem(root, { useIgnore: false })
}

test('a status-pink class or variable is a finding', () => {
  const result = scanApp(
    'pink',
    "export const a = 'border-status-pink-border bg-status-pink-bg'\nexport const b = `fill-[var(--status-pink-icon)]`\n",
  )
  assert.equal(result.ok, false)
  const pink = result.findings.filter((finding) => finding.rule === 'colour-named-status-token')
  assert.deepEqual(
    pink.map(({ line, match }) => ({ line, match })),
    [
      { line: 1, match: 'status-pink-' },
      { line: 1, match: 'status-pink-' },
      { line: 2, match: 'status-pink-' },
    ],
  )
})

test('the semantic status tokens and a comment naming status-pink pass', () => {
  const result = scanApp(
    'semantic',
    "// not --status-pink-bg: it is not in tokens.md\nexport const a = 'border-status-neutral-icon bg-status-success-bg text-status-info-text'\n",
  )
  assert.deepEqual(result.findings, [])
  assert.equal(result.ok, true)
})

// #492 (E20-S13): `<Alert>` defaults to the heavy `light` look, so every Alert names its `style`; an information notice
// is the `Notice` component. That `style` is the Alert's look, not an inline CSS style.
test('an Alert without a style is a finding, even past an arrow function in its props', () => {
  const result = scanApp(
    'alert-missing',
    [
      'export const A = () => <Alert status="error">x</Alert>',
      'export const B = () => <Alert onDismiss={() => go(a > b)}',
      '  status="success">x</Alert>',
      'export const C = () => <Alert onDismiss={() => go()} style="light">x</Alert>',
      '',
    ].join('\n'),
  )
  assert.equal(result.ok, false)
  assert.deepEqual(
    result.findings.map(({ rule, line, match }) => ({ rule, line, match })),
    [
      { rule: 'alert-without-style', line: 1, match: '<Alert' },
      { rule: 'alert-without-style', line: 2, match: '<Alert' },
    ],
  )
})

test('an Alert with a style, a Notice and the Alert parts pass; a style on any other tag is still inline-style', () => {
  const result = scanApp(
    'alert-styled',
    [
      "export const A = () => <Alert style={free ? 'lighter' : 'light'} status=\"information\"><AlertTitle>t</AlertTitle></Alert>",
      'export const B = () => <Notice><AlertDescription>d</AlertDescription></Notice>',
      '// <Alert status="error"> in a comment is no finding',
      'export const C = () => <div style={{ color: x }} />',
      '',
    ].join('\n'),
  )
  assert.deepEqual(
    result.findings.map(({ rule, line }) => ({ rule, line })),
    [{ rule: 'inline-style', line: 4 }],
  )
})

// TEST-VS02 (new app style spec, DD-VS05; #2162): the yellow tokens stay in DecisionCard, StatusTag and the Alert
// wrapper; `ds:check` scans `packages/ui/src` beside the app.
function writeSource(root, relativePath, source) {
  const file = path.join(root, relativePath)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, source)
}

test('an awaiting or status-warning token outside the allowed components is a finding', () => {
  const result = scanApp(
    'awaiting-outside',
    [
      "export const a = 'bg-awaiting text-awaiting-foreground'",
      "export const b = 'hover:border-status-warning-border'",
      'export const c = `fill-[var(--awaiting-border)]`',
      "export const d = 'text-status-warning-text'",
      '',
    ].join('\n'),
  )
  const awaiting = result.findings.filter((finding) => finding.rule === 'awaiting-token-outside-decision')
  assert.deepEqual(
    awaiting.map(({ line, match }) => ({ line, match })),
    [
      { line: 1, match: 'bg-awaiting' },
      { line: 1, match: 'text-awaiting' },
      { line: 2, match: ':border-status-warning' },
      { line: 3, match: '--awaiting-' },
      { line: 4, match: 'text-status-warning' },
    ],
  )
})

test('API values and words that merely contain "awaiting" pass', () => {
  const result = scanApp(
    'awaiting-words',
    "export const tab = 'awaiting_approval'\nexport const t = 'Requests awaiting approval'\nexport const k = 'tab-awaiting_approval'\n",
  )
  assert.deepEqual(
    result.findings.filter((finding) => finding.rule === 'awaiting-token-outside-decision'),
    [],
  )
})

test('the allowed components of @vereino/ui may use the tokens; the extra root is scanned and named from the app', () => {
  const root = path.join(fixtureRoot, 'extra-root')
  const app = path.join(root, 'app')
  writeSource(app, 'src/Page.tsx', "export const a = 'p-2'\n")
  writeSource(root, 'ui/src/member/decision-card.tsx', "export const a = 'bg-awaiting border-awaiting-border'\n")
  writeSource(root, 'ui/src/status/status-tag.tsx', "export const a = 'text-status-warning-icon'\n")
  writeSource(root, 'ui/src/status/notice.tsx', "export const a = 'bg-status-warning-bg'\n")
  writeSource(root, 'ui/src/member/other.tsx', "export const a = 'bg-awaiting'\n")
  const result = scanDesignSystem(app, { useIgnore: false, extraRoots: ['../ui'] })
  assert.equal(result.filesScanned, 5)
  assert.deepEqual(
    result.findings.map(({ file, rule, match }) => ({ file, rule, match })),
    [{ file: '../ui/src/member/other.tsx', rule: 'awaiting-token-outside-decision', match: 'bg-awaiting' }],
  )
})

test('isAllowedFile matches the whole path or a path suffix, and a rule without a list allows nothing', async () => {
  const { DS_RULES, EXTRA_SOURCE_ROOTS, isAllowedFile } = await import('../ds-check.mjs')
  const rule = DS_RULES.find((candidate) => candidate.id === 'awaiting-token-outside-decision')
  assert.deepEqual(EXTRA_SOURCE_ROOTS, ['../ui'])
  assert.equal(isAllowedFile(rule, 'ui/src/status/status-tag.tsx'), true)
  assert.equal(isAllowedFile(rule, '../ui/src/status/status-tag.tsx'), true)
  assert.equal(isAllowedFile(rule, '../ui/src/status/status-tag.tsx.bak'), false)
  assert.equal(isAllowedFile(rule, 'src/xui/src/status/status-tag.tsx'), false)
  assert.equal(isAllowedFile(DS_RULES[0], 'ui/src/status/status-tag.tsx'), false)
})

// TEST-VS02, inventory part (DD-VS05, Q-VS03; #2162): a warning kind is yellow, "waits for your decision or action";
// `.ds-warning-inventory.json` lists per file how many such signals it keeps, and every other use is a finding.
function writeInventory(root, entries) {
  writeSource(root, '.ds-warning-inventory.json', JSON.stringify({ entries }))
}

test('a warning kind outside the inventory is a finding; notification types and the defining components are exempt', () => {
  const root = path.join(fixtureRoot, 'warning-kinds')
  const app = path.join(root, 'app')
  writeSource(
    app,
    'src/Charge.tsx',
    'export const A = () => <StatusTag status="warning">Due</StatusTag>\nexport const t = { late: \'warning\' }\n',
  )
  writeSource(app, 'src/modules/x/notifications.ts', "export const n = { severity: 'warning' }\n")
  writeSource(
    app,
    'src/Words.tsx',
    "export const w = 'warning_given'\nexport const k = 'Warning'\n// 'warning' in a comment\n",
  )
  writeSource(root, 'ui/src/status/status-tag.tsx', "export const k = { warning: { tone: 'warning' } }\n")
  const result = scanDesignSystem(app, { useIgnore: false, extraRoots: ['../ui'] })
  assert.equal(result.ok, false)
  assert.deepEqual(
    result.findings.map(({ file, rule, line, match }) => ({ file, rule, line, match })),
    [
      { file: 'src/Charge.tsx', rule: 'warning-kind-outside-inventory', line: 1, match: 'warning' },
      { file: 'src/Charge.tsx', rule: 'warning-kind-outside-inventory', line: 2, match: 'warning' },
    ],
  )
  assert.deepEqual(result.staleInventory, [])
})

test('the inventory allows its count per file, flags the uses above it and names a count above the real one', () => {
  const root = path.join(fixtureRoot, 'warning-inventory')
  writeSource(
    root,
    'src/Charge.tsx',
    "export const a = 'warning'\nexport const b = 'warning'\nexport const c = 'warning'\n",
  )
  writeSource(root, 'src/Due.tsx', "export const a = 'warning'\n")
  writeInventory(root, [
    { file: 'src/Charge.tsx', count: 2, signal: "the payer's own charge is due" },
    { file: 'src/Due.tsx', count: 1, signal: 'confirm by the deadline' },
    { file: 'src/Gone.tsx', count: 1, signal: 'moved away' },
  ])
  const result = scanDesignSystem(root, { useIgnore: false })
  assert.deepEqual(
    result.findings.map(({ file, line }) => ({ file, line })),
    [{ file: 'src/Charge.tsx', line: 3 }],
  )
  assert.deepEqual(result.staleInventory, [{ file: 'src/Gone.tsx', allowed: 1, found: 0 }])
  assert.equal(result.ok, false)
  writeInventory(root, [
    { file: 'src/Charge.tsx', count: 3, signal: "the payer's own charge is due" },
    { file: 'src/Due.tsx', count: 1, signal: 'confirm by the deadline' },
  ])
  const clean = scanDesignSystem(root, { useIgnore: false })
  assert.deepEqual([clean.findings, clean.staleInventory, clean.errors, clean.ok], [[], [], [], true])
})

test('a malformed inventory is an error', async () => {
  const { readWarningInventory } = await import('../ds-check.mjs')
  const root = path.join(fixtureRoot, 'warning-inventory-bad')
  fs.mkdirSync(root, { recursive: true })
  assert.deepEqual(readWarningInventory(root), { entries: [], errors: [] })
  writeSource(root, '.ds-warning-inventory.json', '{')
  assert.match(readWarningInventory(root).errors[0], /invalid JSON/)
  writeSource(root, '.ds-warning-inventory.json', '{}')
  assert.deepEqual(readWarningInventory(root).errors, ['.ds-warning-inventory.json must contain an entries array.'])
  writeInventory(root, [
    null,
    { file: 'src/A.tsx', count: 0, signal: ' ' },
    { file: 'src/B.tsx', count: 1, signal: 'ok' },
    { file: 'src/B.tsx', count: 1.5, signal: 'ok' },
  ])
  assert.deepEqual(readWarningInventory(root).errors, [
    '.ds-warning-inventory.json entry 1 requires a non-empty file.',
    '.ds-warning-inventory.json entry 2 (src/A.tsx) requires a count of at least 1.',
    '.ds-warning-inventory.json entry 2 (src/A.tsx) requires the signal it keeps yellow.',
    '.ds-warning-inventory.json entry 4 (src/B.tsx) requires a count of at least 1.',
    '.ds-warning-inventory.json entry 4 repeats src/B.tsx.',
  ])
})
