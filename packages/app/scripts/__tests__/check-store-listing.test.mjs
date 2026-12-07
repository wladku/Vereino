// Unit tests for the Google Play store listing check `scripts/check-store-listing.mjs`
// (Google Play spec TEST-GP09, DD-GP10, REQ-GP12; #1194).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  CATALOG_ROOT,
  catalogFiles,
  characterCount,
  checkListing,
  FIELDS,
  IMAGES,
  LISTING_DIR,
  parseSections,
  pngSize,
  publisherProblems,
  REQUIRED_FILES,
  runCli,
  SCREENSHOTS,
  screenshotFiles,
  TEXT_FILES,
  validateListing,
} from '../../../../scripts/check-store-listing.mjs'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..')
const ROOTS = []
after(() => {
  for (const root of ROOTS) fs.rmSync(root, { recursive: true, force: true })
})

/** The first 24 bytes of a PNG (signature + IHDR width and height) are all `pngSize` reads. */
function png(width, height) {
  const bytes = Buffer.alloc(33)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes, 0)
  bytes.writeUInt32BE(13, 8)
  bytes.write('IHDR', 12, 'latin1')
  bytes.writeUInt32BE(width, 16)
  bytes.writeUInt32BE(height, 20)
  return bytes
}

function listing(title = 'Vereino', short = 'Krótki opis', full = 'Pełny opis.') {
  return `# Listing\n\nNotes above the first heading.\n\n## Title\n\n${title}\n\n## Short description\n\n${short}\n\n## Full description\n\n${full}\n`
}

/** A temporary repository root holding a valid listing and one catalog; `overrides` replace or (null) remove files. */
function fixture(overrides = {}, catalogs = { club_core: { 'en.json': { 'a.intro': 'Provided by {publisher}.' } } }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'store-listing-'))
  ROOTS.push(root)
  const dir = path.join(root, LISTING_DIR)
  fs.mkdirSync(dir, { recursive: true })
  const files = {
    'README.md': 'Read me.',
    'listing.pl.md': listing(),
    'listing.en.md': listing('Vereino', 'Short', 'Full.'),
    'data-safety.md': 'Data safety.',
    'content-rating.md': 'Target age group: 18+ only.',
    'screenshots.md': 'Screenshots.',
    'device-test.md': 'Device test.',
    'feature-graphic.svg': '<svg/>',
    'feature-graphic.png': png(1024, 500),
    'icon-512.png': png(512, 512),
    ...overrides,
  }
  for (const [name, content] of Object.entries(files)) {
    if (content === null) continue
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
    fs.writeFileSync(path.join(dir, name), content)
  }
  for (const [moduleId, entries] of Object.entries(catalogs)) {
    const i18n = path.join(root, CATALOG_ROOT, moduleId, 'i18n')
    fs.mkdirSync(i18n, { recursive: true })
    for (const [name, catalog] of Object.entries(entries)) {
      fs.writeFileSync(path.join(i18n, name), typeof catalog === 'string' ? catalog : JSON.stringify(catalog))
    }
  }
  return root
}

function capture() {
  const out = { log: [], error: [] }
  return { out, log: (line) => out.log.push(line), error: (line) => out.error.push(line) }
}

test('the constants name the files, limits and sizes Play asks for', () => {
  assert.deepEqual(
    FIELDS.map((field) => [field.heading, field.max]),
    [
      ['Title', 30],
      ['Short description', 80],
      ['Full description', 4000],
    ],
  )
  assert.deepEqual(IMAGES, [
    { file: 'feature-graphic.png', width: 1024, height: 500 },
    { file: 'icon-512.png', width: 512, height: 512 },
  ])
  assert.deepEqual(REQUIRED_FILES, [...TEXT_FILES, 'feature-graphic.svg', 'feature-graphic.png', 'icon-512.png'])
  assert.deepEqual(SCREENSHOTS, { dir: 'screenshots', width: 1080, height: 1920 })
})

test('parseSections splits on level-2 headings, trims, ignores the preamble and reads CRLF', () => {
  assert.deepEqual([...parseSections('no heading at all')], [])
  const sections = parseSections('preamble\r\n## Title  \r\n\r\n Vereino \r\n## Empty\r\n### Not a section\r\nx')
  assert.deepEqual(
    [...sections],
    [
      ['Title', 'Vereino'],
      ['Empty', '### Not a section\nx'],
    ],
  )
})

test('characterCount counts code points, so Polish letters and emoji count once', () => {
  assert.equal(characterCount('Usuń'), 4)
  assert.equal(characterCount('⚽ klub'), 6)
})

test('validateListing accepts a listing within the limits and lists every problem', () => {
  assert.deepEqual(validateListing('l.md', listing()), [])
  assert.deepEqual(validateListing('l.md', listing('x'.repeat(30), 'y'.repeat(80), 'ż'.repeat(4000))), [])
  assert.deepEqual(validateListing('l.md', listing('x'.repeat(31), 'y'.repeat(81), 'z'.repeat(4001))), [
    'l.md: "Title" has 31 characters, at most 30',
    'l.md: "Short description" has 81 characters, at most 80',
    'l.md: "Full description" has 4001 characters, at most 4000',
  ])
  assert.deepEqual(validateListing('l.md', '## Title\n\n## Other\ntext'), [
    'l.md: "Title" is empty',
    'l.md: section "## Short description" is missing',
    'l.md: section "## Full description" is missing',
  ])
})

test('pngSize reads the IHDR size and refuses what is not a PNG', () => {
  assert.deepEqual(pngSize(png(1080, 1920)), { width: 1080, height: 1920 })
  assert.equal(pngSize(Buffer.from('short')), null)
  assert.equal(pngSize(Buffer.alloc(40)), null)
  const noHeader = png(1, 1)
  noHeader.write('IDAT', 12, 'latin1')
  assert.equal(pngSize(noHeader), null)
})

test('publisherProblems allows only the placeholder after a publisher phrase', () => {
  for (const ok of [
    'Vereino is provided by {publisher}.',
    'Published by {publisher}',
    'aplikacji udostępnianej przez {publisher}.',
    'Udostępniane przez: {publisher}',
    '**Publisher**: {publisher}',
    'Wydawca: {publisher}',
    'Developer name: **{publisher}**',
    'Wydawca Vereino jest administratorem.',
    "the publisher's account, the Publisher account",
    '{publisher} is the controller; VEREINO_STORE_PUBLISHER_NAME',
    'unprovided byte',
  ]) {
    assert.deepEqual(publisherProblems('f', ok, null), [], ok)
  }
  assert.deepEqual(publisherProblems('f', 'Provided by Jan Kowalski. Wydawca: ACME', null), [
    'f: "Provided by" must be followed by {publisher}, never a name',
    'f: "Wydawca:" must be followed by {publisher}, never a name',
  ])
  assert.deepEqual(publisherProblems('f', 'udostępniane przez firmę X', null), [
    'f: "udostępniane przez" must be followed by {publisher}, never a name',
  ])
  assert.deepEqual(publisherProblems('f', 'Made by acme sp. z o.o.', 'ACME'), [
    "f: contains the publisher's name (VEREINO_STORE_PUBLISHER_NAME); use {publisher}",
  ])
  assert.deepEqual(publisherProblems('f', 'Made by someone else', 'ACME'), [])
})

test('catalogFiles lists every module catalog, sorted, and nothing without a modules folder', () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'store-listing-'))
  ROOTS.push(empty)
  assert.deepEqual(catalogFiles(empty), [])
  const root = fixture({}, { zeta: { 'pl.json': {}, 'en.json': {}, 'notes.txt': 'x' }, alpha: { 'en.json': {} } })
  fs.mkdirSync(path.join(root, CATALOG_ROOT, 'no_i18n'))
  assert.deepEqual(catalogFiles(root), [
    `${CATALOG_ROOT}/alpha/i18n/en.json`,
    `${CATALOG_ROOT}/zeta/i18n/en.json`,
    `${CATALOG_ROOT}/zeta/i18n/pl.json`,
  ])
})

test('screenshotFiles lists the PNGs of the screenshots folder with the phone size', () => {
  const root = fixture()
  const dir = path.join(root, LISTING_DIR)
  assert.deepEqual(screenshotFiles(dir), [])
  fs.mkdirSync(path.join(dir, 'screenshots'))
  fs.writeFileSync(path.join(dir, 'screenshots', 'pl-02.PNG'), png(1080, 1920))
  fs.writeFileSync(path.join(dir, 'screenshots', 'pl-01.png'), png(1080, 1920))
  fs.writeFileSync(path.join(dir, 'screenshots', 'README.txt'), 'x')
  assert.deepEqual(screenshotFiles(dir), [
    { file: 'screenshots/pl-01.png', width: 1080, height: 1920 },
    { file: 'screenshots/pl-02.PNG', width: 1080, height: 1920 },
  ])
})

test('checkListing accepts a complete listing', () => {
  const root = fixture({ 'screenshots/pl-01-today.png': png(1080, 1920) })
  assert.deepEqual(checkListing(root, null), [])
  assert.deepEqual(checkListing(root, 'Nobody Ltd'), [])
})

test('checkListing reports missing files, bad images, the audience and publisher names', () => {
  const root = fixture(
    {
      'listing.en.md': null,
      'content-rating.md': 'Everyone.',
      'icon-512.png': png(256, 256),
      'feature-graphic.png': 'not a png',
      'screenshots/pl-01.png': png(1080, 1080),
      'data-safety.md': 'Provided by ACME.',
    },
    {
      club_core: { 'en.json': { 'a.intro': 'Wydawca: ACME', 'a.nested': { deep: 'Provided by ACME' } } },
    },
  )
  assert.deepEqual(checkListing(root, 'ACME'), [
    `${LISTING_DIR}/listing.en.md: file not found`,
    `${LISTING_DIR}/feature-graphic.png: not a PNG`,
    `${LISTING_DIR}/icon-512.png: 256x256, must be 512x512`,
    `${LISTING_DIR}/screenshots/pl-01.png: 1080x1080, must be 1080x1920`,
    `${LISTING_DIR}/content-rating.md: must declare the target audience 18+ (BR-GP4)`,
    `${LISTING_DIR}/data-safety.md: "Provided by" must be followed by {publisher}, never a name`,
    `${LISTING_DIR}/data-safety.md: contains the publisher's name (VEREINO_STORE_PUBLISHER_NAME); use {publisher}`,
    `${CATALOG_ROOT}/club_core/i18n/en.json a.intro: "Wydawca:" must be followed by {publisher}, never a name`,
    `${CATALOG_ROOT}/club_core/i18n/en.json a.intro: contains the publisher's name (VEREINO_STORE_PUBLISHER_NAME); use {publisher}`,
  ])
})

test('checkListing skips the checks of files that are missing and reports each missing one', () => {
  const removed = Object.fromEntries(REQUIRED_FILES.map((file) => [file, null]))
  const root = fixture(removed, {})
  assert.deepEqual(
    checkListing(root, null),
    REQUIRED_FILES.map((file) => `${LISTING_DIR}/${file}: file not found`),
  )
})

test('runCli prints the result, takes --root and the configured name from the environment', () => {
  const good = fixture()
  const ok = capture()
  assert.equal(runCli({ argv: ['--root', good], cwd: '/', env: {}, log: ok.log, error: ok.error }), 0)
  assert.deepEqual(ok.out, { log: [`store-listing:check: ${LISTING_DIR} valid (pl, en)`], error: [] })

  const named = fixture({ 'README.md': 'Made by ACME.' })
  const bad = capture()
  assert.equal(runCli({ argv: [], cwd: named, env: { VEREINO_STORE_PUBLISHER_NAME: ' ACME ' }, ...bad }), 1)
  assert.deepEqual(bad.out.error, [
    `${LISTING_DIR}/README.md: contains the publisher's name (VEREINO_STORE_PUBLISHER_NAME); use {publisher}`,
    'store-listing:check: 1 problem(s)',
  ])

  const blank = capture()
  assert.equal(runCli({ argv: ['--root'], cwd: named, env: { VEREINO_STORE_PUBLISHER_NAME: '  ' }, ...blank }), 0)
})

test('runCli with its defaults checks the current directory and prints to the console', (t) => {
  const previous = process.cwd()
  const saved = process.env.VEREINO_STORE_PUBLISHER_NAME
  delete process.env.VEREINO_STORE_PUBLISHER_NAME
  const logged = t.mock.method(console, 'log', () => {})
  const errored = t.mock.method(console, 'error', () => {})
  process.chdir(fixture())
  try {
    assert.equal(runCli(), 0)
    assert.equal(logged.mock.callCount(), 1)
    assert.equal(runCli({ argv: ['--root', fixture({ 'README.md': null })], env: {} }), 1)
    assert.deepEqual(
      errored.mock.calls.map((call) => call.arguments[0]),
      [`${LISTING_DIR}/README.md: file not found`, 'store-listing:check: 1 problem(s)'],
    )
  } finally {
    process.chdir(previous)
    if (saved !== undefined) process.env.VEREINO_STORE_PUBLISHER_NAME = saved
  }
})

test('the committed listing passes the check', () => {
  const c = capture()
  assert.equal(runCli({ argv: ['--root', REPO_ROOT], env: {}, log: c.log, error: c.error }), 0, c.out.error.join('\n'))
})
