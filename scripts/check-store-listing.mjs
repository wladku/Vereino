#!/usr/bin/env node
// Google Play store listing check (Google Play spec DD-GP10, REQ-GP12, TEST-GP09, GP-AC-13; E40-S05 #1194).
//
//   node scripts/check-store-listing.mjs [--root <repo-root>]
//
// The listing of the Android app "Vereino" lives in `docs/store/google-play/` and is entered into Play Console by the
// owner (docs/store/google-play/README.md). This check is the `store-listing:check` step of `yarn verify`:
//
// - every required file is present;
// - `listing.pl.md` and `listing.en.md` each have the sections `## Title` (at most 30 characters), `## Short
//   description` (at most 80) and `## Full description` (at most 4000), none empty, counted in Unicode code points
//   as Play Console counts them;
// - the PNGs have the sizes Play asks for: the feature graphic 1024x500, the icon 512x512, every phone screenshot in
//   `screenshots/` 1080x1920;
// - `content-rating.md` declares the target audience "18+" (BR-GP4);
// - the publisher's name never appears in the repository (D-055 §5): in the listing files and in every module's i18n
//   catalog, a publisher phrase ("provided by", "published by", "publisher", "udostępniane przez", "wydawca", ...) is
//   followed by the placeholder `{publisher}` only, and when `VEREINO_STORE_PUBLISHER_NAME` is set (the owner's machine)
//   its value appears in none of those files.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const LISTING_DIR = 'docs/store/google-play'
export const CATALOG_ROOT = 'packages/app/src/modules'
export const LANGUAGES = ['pl', 'en']
export const PLACEHOLDER = '{publisher}'

/** Play Console's limits per listing field, in characters. */
export const FIELDS = [
  { heading: 'Title', max: 30 },
  { heading: 'Short description', max: 80 },
  { heading: 'Full description', max: 4000 },
]

/** Text files whose publisher references are checked, besides the i18n catalogs. */
export const TEXT_FILES = [
  'README.md',
  'listing.pl.md',
  'listing.en.md',
  'data-safety.md',
  'content-rating.md',
  'screenshots.md',
  'device-test.md',
]

/** PNG files and the size Play asks for. */
export const IMAGES = [
  { file: 'feature-graphic.png', width: 1024, height: 500 },
  { file: 'icon-512.png', width: 512, height: 512 },
]

export const REQUIRED_FILES = [...TEXT_FILES, 'feature-graphic.svg', ...IMAGES.map((image) => image.file)]

/** Phone screenshots (optional until the demo club exists): every PNG in this folder must have this size. */
export const SCREENSHOTS = { dir: 'screenshots', width: 1080, height: 1920 }

/**
 * Phrases that introduce who provides the app, each to be followed by the placeholder: "provided by", "published by",
 * "udostępniane przez" (any ending), and a label with a colon ("Publisher:", "Wydawca:", "Developer name:", also in
 * bold). A plain noun such as "the publisher's account" or "Wydawca Vereino" introduces no name and is not matched.
 */
const PUBLISHER_PHRASE =
  /(?<![\p{L}\p{N}_])(?:(?:provided by|published by|udostępnian\p{L}* przez)(?![\p{L}\p{N}_])|(?:publisher|wydawca|developer name)(?:\*\*)?\s*:)\s*:?\s*(?:\*\*)?\s*/giu

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/**
 * The text of each `## <heading>` section of a listing file, trimmed; text before the first heading is ignored.
 * @param {string} markdown
 * @returns {Map<string, string>}
 */
export function parseSections(markdown) {
  const sections = new Map()
  let current = null
  /** @type {string[]} */
  let lines = []
  for (const line of markdown.split(/\r?\n/)) {
    const match = /^## (.+?)\s*$/.exec(line)
    if (match) {
      if (current !== null) sections.set(current, lines.join('\n').trim())
      current = match[1]
      lines = []
    } else {
      lines.push(line)
    }
  }
  if (current !== null) sections.set(current, lines.join('\n').trim())
  return sections
}

/** Characters as Play Console counts them (Unicode code points). */
export function characterCount(text) {
  return [...text].length
}

/**
 * Problems of one listing file; an empty array means valid.
 * @param {string} file name used in the messages
 * @param {string} markdown
 * @returns {string[]}
 */
export function validateListing(file, markdown) {
  const sections = parseSections(markdown)
  const errors = []
  for (const { heading, max } of FIELDS) {
    const text = sections.get(heading)
    if (text === undefined) {
      errors.push(`${file}: section "## ${heading}" is missing`)
    } else if (text === '') {
      errors.push(`${file}: "${heading}" is empty`)
    } else if (characterCount(text) > max) {
      errors.push(`${file}: "${heading}" has ${String(characterCount(text))} characters, at most ${String(max)}`)
    }
  }
  return errors
}

/**
 * Width and height of a PNG from its IHDR chunk, or null when the bytes are not a PNG.
 * @param {Buffer} bytes
 * @returns {{ width: number, height: number } | null}
 */
export function pngSize(bytes) {
  if (bytes.length < 24 || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return null
  if (bytes.toString('latin1', 12, 16) !== 'IHDR') return null
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
}

/**
 * Publisher references in one text that are not the placeholder, and every occurrence of the configured name.
 * @param {string} file name used in the messages
 * @param {string} text
 * @param {string | null} publisherName the configured `VEREINO_STORE_PUBLISHER_NAME`, or null
 * @returns {string[]}
 */
export function publisherProblems(file, text, publisherName) {
  const errors = []
  for (const match of text.matchAll(PUBLISHER_PHRASE)) {
    const after = text.slice(match.index + match[0].length)
    if (!after.startsWith(PLACEHOLDER)) {
      errors.push(`${file}: "${match[0].trim()}" must be followed by ${PLACEHOLDER}, never a name`)
    }
  }
  if (publisherName && text.toLowerCase().includes(publisherName.toLowerCase())) {
    errors.push(`${file}: contains the publisher's name (VEREINO_STORE_PUBLISHER_NAME); use ${PLACEHOLDER}`)
  }
  return errors
}

/**
 * The PNGs of the screenshots folder under the listing directory, with the size each must have.
 * @param {string} dir the listing directory
 * @returns {{ file: string, width: number, height: number }[]}
 */
export function screenshotFiles(dir) {
  const shots = path.join(dir, SCREENSHOTS.dir)
  if (!fs.existsSync(shots)) return []
  return fs
    .readdirSync(shots)
    .filter((name) => name.toLowerCase().endsWith('.png'))
    .sort()
    .map((name) => ({ file: `${SCREENSHOTS.dir}/${name}`, width: SCREENSHOTS.width, height: SCREENSHOTS.height }))
}

/** Every module i18n catalog under `root`, relative to it, sorted. */
export function catalogFiles(root) {
  const modulesDir = path.join(root, CATALOG_ROOT)
  if (!fs.existsSync(modulesDir)) return []
  const files = []
  for (const moduleId of fs.readdirSync(modulesDir).sort()) {
    const i18nDir = path.join(modulesDir, moduleId, 'i18n')
    if (!fs.existsSync(i18nDir)) continue
    for (const name of fs.readdirSync(i18nDir).sort()) {
      if (name.endsWith('.json')) files.push(path.posix.join(CATALOG_ROOT, moduleId, 'i18n', name))
    }
  }
  return files
}

/**
 * Every problem of the listing under `root`; an empty array means valid.
 * @param {string} root
 * @param {string | null} publisherName
 * @returns {string[]}
 */
export function checkListing(root, publisherName) {
  const dir = path.join(root, LISTING_DIR)
  const errors = []
  for (const file of REQUIRED_FILES) {
    if (!fs.existsSync(path.join(dir, file))) errors.push(`${LISTING_DIR}/${file}: file not found`)
  }
  const read = (file) => {
    const full = path.join(dir, file)
    return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : null
  }
  for (const language of LANGUAGES) {
    const file = `listing.${language}.md`
    const text = read(file)
    if (text !== null) errors.push(...validateListing(`${LISTING_DIR}/${file}`, text))
  }
  for (const { file, width, height } of [...IMAGES, ...screenshotFiles(dir)]) {
    const full = path.join(dir, file)
    if (!fs.existsSync(full)) continue
    const size = pngSize(fs.readFileSync(full))
    if (size === null) {
      errors.push(`${LISTING_DIR}/${file}: not a PNG`)
    } else if (size.width !== width || size.height !== height) {
      errors.push(
        `${LISTING_DIR}/${file}: ${String(size.width)}x${String(size.height)}, must be ${String(width)}x${String(height)}`,
      )
    }
  }
  const rating = read('content-rating.md')
  if (rating !== null && !rating.includes('18+')) {
    errors.push(`${LISTING_DIR}/content-rating.md: must declare the target audience 18+ (BR-GP4)`)
  }
  for (const file of TEXT_FILES) {
    const text = read(file)
    if (text !== null) errors.push(...publisherProblems(`${LISTING_DIR}/${file}`, text, publisherName))
  }
  for (const file of catalogFiles(root)) {
    const catalog = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'))
    for (const [key, value] of Object.entries(catalog)) {
      if (typeof value === 'string') errors.push(...publisherProblems(`${file} ${key}`, value, publisherName))
    }
  }
  return errors
}

/**
 * @param {{ argv?: string[], cwd?: string, env?: Record<string, string | undefined>, log?: (line: string) => void,
 *   error?: (line: string) => void }} [options]
 * @returns {number}
 */
export function runCli({
  argv = process.argv.slice(2),
  cwd = process.cwd(),
  env = process.env,
  log = (line) => console.log(line),
  error = (line) => console.error(line),
} = {}) {
  const index = argv.indexOf('--root')
  const root = index >= 0 && argv[index + 1] ? path.resolve(cwd, argv[index + 1]) : cwd
  const publisherName = env.VEREINO_STORE_PUBLISHER_NAME?.trim() || null
  const errors = checkListing(root, publisherName)
  if (errors.length > 0) {
    for (const message of errors) error(message)
    error(`store-listing:check: ${String(errors.length)} problem(s)`)
    return 1
  }
  log(`store-listing:check: ${LISTING_DIR} valid (${LANGUAGES.join(', ')})`)
  return 0
}

/* node:coverage ignore next 3 */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = runCli()
}
