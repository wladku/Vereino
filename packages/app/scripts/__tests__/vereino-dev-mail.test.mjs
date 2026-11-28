// Unit tests for `yarn dev:mail`, the reader of the local e-mail capture (#912).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import {
  DEFAULT_CAPTURE_FILE,
  formatEmail,
  newestEmails,
  parseArgs,
  readEnvValue,
  readFileOrNull,
  resolveCapture,
  run,
  signInCode,
} from '../vereino-dev-mail.mjs'

const APP = path.resolve('/repo/packages/app')
const codeMail = {
  to: 'superadmin@example.com',
  subject: 'Your Vereino sign-in code: 123 456',
  text: 'Enter this code to finish signing in.',
  links: [],
  capturedAt: '2026-11-28T17:00:00.000Z',
}
const inviteMail = {
  to: 'Parent@Example.com',
  subject: 'You are invited',
  text: '',
  links: ['http://localhost:3000/club/i/abc'],
  capturedAt: '2026-11-28T17:05:00.000Z',
}
const capture = [JSON.stringify(codeMail), '{"to": broken', 'not json', JSON.stringify(inviteMail), ''].join('\n')

test('parseArgs reads --to and --count and refuses anything else', () => {
  assert.deepEqual(parseArgs([]), { to: null, count: 1 })
  assert.deepEqual(parseArgs(['--to', ' Parent@Example.com ', '--count', '3']), { to: 'parent@example.com', count: 3 })
  for (const argv of [['--to'], ['--count', '0'], ['--count', 'x'], ['--verbose']]) {
    assert.match(String(/** @type {{ error: string }} */ (parseArgs(argv)).error), /usage: yarn dev:mail/)
  }
})

test('readEnvValue reads one line, drops quotes and ignores a commented line', () => {
  assert.equal(readEnvValue('A=1\nB="two"\n', 'B'), 'two')
  assert.equal(readEnvValue('# A=1\n', 'A'), undefined)
})

test('resolveCapture prefers the process environment, then the env file, then the platform default', () => {
  assert.deepEqual(resolveCapture({}, '', APP), { file: DEFAULT_CAPTURE_FILE, testMode: false })
  assert.deepEqual(resolveCapture({}, 'OM_TEST_MODE=1\nOM_TEST_EMAIL_CAPTURE_PATH=.mercato/mail.jsonl\n', APP), {
    file: path.join(APP, '.mercato', 'mail.jsonl'),
    testMode: true,
  })
  const absolute = path.resolve('/elsewhere/mail.jsonl')
  assert.deepEqual(
    resolveCapture({ OM_TEST_MODE: 'true', OM_TEST_EMAIL_CAPTURE_PATH: absolute }, 'OM_TEST_MODE=0\n', APP),
    { file: absolute, testMode: true },
  )
  assert.equal(resolveCapture({ OM_TEST_MODE: '0' }, 'OM_TEST_MODE=1\n', APP).testMode, false)
})

test('newestEmails skips broken lines, filters by address and keeps the newest', () => {
  assert.deepEqual(newestEmails(capture, { to: null, count: 1 }), [inviteMail])
  assert.deepEqual(newestEmails(capture, { to: null, count: 5 }), [codeMail, inviteMail])
  assert.deepEqual(newestEmails(capture, { to: 'parent@example.com', count: 1 }), [inviteMail])
  assert.deepEqual(newestEmails(capture, { to: 'nobody@example.com', count: 1 }), [])
})

test('signInCode reads the code at the end of a sign-in subject', () => {
  assert.equal(signInCode(codeMail.subject), '123456')
  assert.equal(signInCode(inviteMail.subject), null)
  assert.equal(signInCode(undefined), null)
})

test('formatEmail shows the code, the text and the links that are there', () => {
  assert.deepEqual(formatEmail(codeMail), [
    '2026-11-28T17:00:00.000Z  to superadmin@example.com',
    'Subject: Your Vereino sign-in code: 123 456',
    'Sign-in code: 123456',
    'Enter this code to finish signing in.',
  ])
  assert.deepEqual(formatEmail(inviteMail), [
    '2026-11-28T17:05:00.000Z  to Parent@Example.com',
    'Subject: You are invited',
    'Links: http://localhost:3000/club/i/abc',
  ])
  assert.deepEqual(formatEmail({ to: 'a@b.c', subject: 'Hi' }), ['(no time)  to a@b.c', 'Subject: Hi'])
})

/** @param {Record<string, string>} files */
function runWith(argv, files, env = {}) {
  const lines = []
  const code = run({
    argv,
    env,
    readFile: (file) => files[file] ?? null,
    log: (line) => lines.push(line),
    appRoot: APP,
  })
  return { code, lines }
}

test('run prints the newest captured e-mail with its sign-in code', () => {
  const file = path.join(APP, '.mercato', 'email-capture.jsonl')
  const env = `OM_TEST_MODE=1\nOM_TEST_EMAIL_CAPTURE_PATH=${file}\n`
  const { code, lines } = runWith(['--to', 'superadmin@example.com'], {
    [path.join(APP, '.env')]: env,
    [file]: capture,
  })
  assert.equal(code, 0)
  assert.equal(lines[0], `E-mail capture: ${file}`)
  assert.match(lines[1], /Sign-in code: 123456/)
  assert.equal(lines.length, 2)
})

test('run explains an empty capture, a missing OM_TEST_MODE and a bad option', () => {
  const missing = runWith([], {})
  assert.equal(missing.code, 1)
  assert.deepEqual(missing.lines, [
    `E-mail capture: ${DEFAULT_CAPTURE_FILE}`,
    'OM_TEST_MODE is not on: set OM_TEST_MODE=1 in packages/app/.env (local runs only) and restart yarn dev.',
    'No e-mail captured yet.',
  ])
  const filtered = runWith(['--to', 'x@y.z'], { [DEFAULT_CAPTURE_FILE]: capture }, { OM_TEST_MODE: '1' })
  assert.equal(filtered.code, 1)
  assert.equal(filtered.lines.at(-1), 'No e-mail to x@y.z captured yet.')
  const bad = runWith(['--nope'], {})
  assert.equal(bad.code, 1)
  assert.match(bad.lines[0], /unknown or incomplete option: --nope/)
})

test('readFileOrNull reads an existing file and answers null for a missing one', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-dev-mail-'))
  try {
    const file = path.join(dir, 'capture.jsonl')
    assert.equal(readFileOrNull(file), null)
    fs.writeFileSync(file, 'x')
    assert.equal(readFileOrNull(file), 'x')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
