// Glossary check (navigation spec REQ-N11, DD-N12, TEST-N10; issues #257, #494).
// D-031 §2 makes the mockup's words the application's words. The spec's "Glossary (D-031 §2)" retires terms; this check
// keeps them out of the catalogs while other specs keep adding texts. It reads the Polish and the English catalogs of
// every module and of the application, and knows two kinds of rule:
// - a retired term: a pattern no value of that locale may contain (within the term's key scope);
// - a term pair: a Polish pattern that is wrong where the English value of the same key names a given thing — "zajęcia"
//   where English says "session" (glossary rule 1: one meeting is "termin"), "trener" on the labels of the person who
//   runs a session or an activity (rule 2: "prowadzący").
// Rules 1 and 2 otherwise depend on meaning and are left to the native-reader review.
// A value may keep a matched term only through an entry { key, pattern, reason } of check-glossary.allow.json; an entry
// that no longer matches its value is stale and fails too, so the allow-list never outlives the text it excuses.
// The vocabulary rule (section vocabulary spec REQ-SV12, D-065; #1680): every key whose Polish value names the
// `sport` words ("trener", "zawodni…") or whose English value names "coach" or "player" as a whole word is an inventory
// key; it needs the whole-sentence variants `<key>__instruction` and `<key>__classes` in both catalogs of its module,
// a variant needs its base key, and a variant must not contain the `sport` words of its locale. Keys that keep the
// default words in every vocabulary are listed with a reason in check-glossary.vocabulary-stays.json (stale entries
// fail). The rule covers the modules of VOCABULARY_MODULES, widened per phase of the spec.
// Usage: node scripts/check-glossary.mjs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { APP_ROOT } from './vereino-paths.mjs'

export const ALLOW_LIST_FILE = 'scripts/check-glossary.allow.json'
export const VOCABULARY_STAYS_FILE = 'scripts/check-glossary.vocabulary-stays.json'

export const LOCALES = ['pl', 'en']

const everyKey = () => true
const navGroup = (key) => key.endsWith('.nav.group')

// The keys that label the person running a session or an activity (glossary rule 2): pickers, columns, "no coach",
// "change coach", and the hand-over choice of a leaving coach. Role, contract and context labels keep "trener".
const RUNS_IT_KEY =
  /(?:\.(?:columns|fields|session|calendar|substitutions|details)\.coach|\.(?:noCoach|needsCoach|changeCoach|changeCoachTitle|chooseCoach|assignCoach|defaultCoach)|\.handOver\.unassigned)$/

// The rules, complete. `scope` decides which keys a rule applies to; `en`, when present, makes it a term pair: the rule
// applies only where the English value of the same key matches it.
export const RETIRED_TERMS = [
  { locale: 'pl', pattern: 'wnios', replacement: 'zgłoszenie', scope: everyKey },
  { locale: 'pl', pattern: 'zdarze', replacement: 'incydent', scope: (key) => key.startsWith('facilities.') },
  { locale: 'pl', pattern: 'stawk\\p{L}* najmu', replacement: 'cennik wynajmu', scope: everyKey },
  { locale: 'pl', pattern: 'zamówieni\\p{L}* grupow', replacement: 'zamówienie klubowe', scope: everyKey },
  { locale: 'pl', pattern: 'niestawieni', replacement: 'nie stawił się', scope: everyKey },
  { locale: 'pl', pattern: 'obiekt', replacement: 'miejsce', scope: (key) => key.startsWith('club_core.places.') },
  { locale: 'pl', pattern: 'składk\\p{L}* i zniżk', replacement: 'Cenniki i zniżki', scope: everyKey },
  { locale: 'pl', pattern: 'harmonogram', replacement: 'Zajęcia', scope: navGroup },
  { locale: 'pl', pattern: '^grupy$', replacement: 'Zajęcia', scope: navGroup },
  { locale: 'pl', pattern: 'wiadomości', replacement: 'Komunikacja', scope: navGroup },
  { locale: 'pl', pattern: 'płatności', replacement: 'Finanse', scope: navGroup },
  { locale: 'pl', pattern: 'obiekty', replacement: 'Obiekt', scope: navGroup },
  {
    locale: 'pl',
    pattern: 'zaję(?:cia|ć|ciach|ciom|ciami)(?!\\p{L})',
    en: '\\bsessions?\\b',
    replacement: 'termin',
    scope: everyKey,
  },
  {
    locale: 'pl',
    pattern: 'trener',
    en: '\\bcoach|\\bunassigned\\b',
    replacement: 'prowadzący',
    scope: (key) => RUNS_IT_KEY.test(key),
  },
  // One word for the attendance state "expected" on every screen: the coach's list says "Oczekiwany" (#1269).
  { locale: 'pl', pattern: 'spodziewan', en: '\\bexpected\\b', replacement: 'oczekiwany', scope: everyKey },
  { locale: 'en', pattern: 'sparring', replacement: 'friendly', scope: everyKey },
  { locale: 'en', pattern: 'schedule', replacement: 'Classes', scope: navGroup },
  { locale: 'en', pattern: '^groups$', replacement: 'Classes', scope: navGroup },
  { locale: 'en', pattern: 'messages', replacement: 'Communication', scope: navGroup },
  { locale: 'en', pattern: 'payments', replacement: 'Finance', scope: navGroup },
  { locale: 'en', pattern: 'facilities', replacement: 'Facility', scope: navGroup },
]

// The catalogs of one locale: every module's and the application's own.
export function catalogFiles(appRoot = APP_ROOT, locale = 'pl') {
  const modulesDir = path.join(appRoot, 'src', 'modules')
  const moduleCatalogs = fs
    .readdirSync(modulesDir)
    .sort()
    .map((id) => path.join('src', 'modules', id, 'i18n', `${locale}.json`))
  return [...moduleCatalogs, path.join('src', 'i18n', `${locale}.json`)].filter((file) =>
    fs.existsSync(path.join(appRoot, file)),
  )
}

// Every (key, pattern) match of one catalog, in catalog order. `english` is the English catalog beside a Polish one;
// a term pair applies only where its English value matches.
export function findRetiredTerms(file, catalog, terms = RETIRED_TERMS, english = {}) {
  const matches = []
  for (const [key, value] of Object.entries(catalog)) {
    if (typeof value !== 'string') continue
    for (const term of terms) {
      if (!term.scope(key) || !new RegExp(term.pattern, 'iu').test(value)) continue
      if (term.en && !(typeof english[key] === 'string' && new RegExp(term.en, 'iu').test(english[key]))) continue
      matches.push({ file, key, pattern: term.pattern, replacement: term.replacement, value })
    }
  }
  return matches
}

// Splits the matches into allow-listed and offending ones and reports allow-list entries that match nothing.
export function applyAllowList(matches, allowList) {
  const allowed = (match) => allowList.some((entry) => entry.key === match.key && entry.pattern === match.pattern)
  const errors = matches
    .filter((match) => !allowed(match))
    .map(
      (match) =>
        `${match.file}: "${match.key}" uses the retired term /${match.pattern}/ ("${match.value}"); write "${match.replacement}" or allow-list the key in ${ALLOW_LIST_FILE}`,
    )
  for (const entry of allowList) {
    if (!matches.some((match) => match.key === entry.key && match.pattern === entry.pattern)) {
      errors.push(`${ALLOW_LIST_FILE}: the entry "${entry.key}" /${entry.pattern}/ matches no catalog value; remove it`)
    }
  }
  return errors
}

// An allow-list entry needs a key, one of the rule patterns and a reason.
export function readAllowList(appRoot = APP_ROOT) {
  const file = path.join(appRoot, ALLOW_LIST_FILE)
  if (!fs.existsSync(file)) return { entries: [], errors: [] }
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
  const entries = Array.isArray(parsed.entries) ? parsed.entries : []
  const errors = []
  if (!Array.isArray(parsed.entries)) errors.push(`${ALLOW_LIST_FILE}: "entries" must be an array`)
  for (const entry of entries) {
    const known = RETIRED_TERMS.some((term) => term.pattern === entry.pattern)
    if (!entry.key || !known || !entry.reason) {
      errors.push(`${ALLOW_LIST_FILE}: every entry needs "key", a retired "pattern" and a "reason" (${JSON.stringify(entry)})`)
    }
  }
  return { entries, errors }
}

// The vocabularies with variant keys and the words of the default one, as `@vereino/core` `vocabulary.ts` defines them
// (VARIANT_VOCABULARY_IDS, VOCABULARY_WORDS.sport; the unit test keeps both in step).
export const VARIANT_VOCABULARIES = ['instruction', 'classes']
export const DEFAULT_WORD_PATTERNS = { pl: 'trener|zawodni', en: '\\b(?:coach|coaches|player|players)\\b' }

// The modules the vocabulary rule covers: `null` for every module (phase 2, #1682); phase 1 covered only `activities`
// and `groups`. A list narrows the rule (the unit tests use one).
export const VOCABULARY_MODULES = null

const VARIANT_SUFFIX = new RegExp(`__(?:${VARIANT_VOCABULARIES.join('|')})$`)

// Placeholders such as `{coach}` are parameter names, not words, and never count.
const namesDefaultWords = (locale, value) =>
  typeof value === 'string' && new RegExp(DEFAULT_WORD_PATTERNS[locale], 'iu').test(value.replace(/\{[^{}]*\}/g, ''))

// The base key of a variant key, or null for a key without a variant suffix.
export function variantBase(key) {
  const match = VARIANT_SUFFIX.exec(key)
  return match && match.index > 0 ? key.slice(0, match.index) : null
}

// The inventory of one module: every base key whose Polish or English value names the default words, in key order.
export function vocabularyInventory(pl, en) {
  const keys = new Set([...Object.keys(pl), ...Object.keys(en)])
  return [...keys]
    .filter((key) => variantBase(key) === null && (namesDefaultWords('pl', pl[key]) || namesDefaultWords('en', en[key])))
    .sort()
}

// The problems of one module's two catalogs and its inventory coverage. `stays` holds the keys exempt from variants.
export function checkVocabularyCatalogs(moduleId, catalogs, stays = new Set()) {
  const errors = []
  const inventory = vocabularyInventory(catalogs.pl, catalogs.en).filter((key) => !stays.has(key))
  let covered = 0
  for (const key of inventory) {
    const missing = LOCALES.flatMap((locale) =>
      VARIANT_VOCABULARIES.filter((vocabulary) => typeof catalogs[locale][`${key}__${vocabulary}`] !== 'string').map(
        (vocabulary) => `${locale}:${key}__${vocabulary}`,
      ),
    )
    if (missing.length === 0) covered += 1
    else errors.push(`${moduleId}: "${key}" names the default words for people and lacks the variant(s) ${missing.join(', ')}; write whole-sentence variants or list it in ${VOCABULARY_STAYS_FILE}`)
  }
  for (const locale of LOCALES) {
    for (const [key, value] of Object.entries(catalogs[locale])) {
      const base = variantBase(key)
      if (base === null) continue
      if (!(base in catalogs[locale])) errors.push(`${moduleId}: the variant "${key}" (${locale}) has no base key "${base}"; remove it`)
      if (namesDefaultWords(locale, value)) errors.push(`${moduleId}: the variant "${key}" (${locale}) uses a default word for people ("${value}")`)
    }
  }
  return { errors, inventory: inventory.length, covered }
}

// A stays entry needs a key and a reason.
export function readVocabularyStays(appRoot = APP_ROOT) {
  const file = path.join(appRoot, VOCABULARY_STAYS_FILE)
  if (!fs.existsSync(file)) return { entries: [], errors: [] }
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
  const entries = Array.isArray(parsed.entries) ? parsed.entries : []
  const errors = Array.isArray(parsed.entries) ? [] : [`${VOCABULARY_STAYS_FILE}: "entries" must be an array`]
  for (const entry of entries) {
    if (!entry.key || !entry.reason) errors.push(`${VOCABULARY_STAYS_FILE}: every entry needs "key" and "reason" (${JSON.stringify(entry)})`)
  }
  return { entries, errors }
}

// The vocabulary rule over the covered modules; a stays entry is stale when its key is in no module's inventory.
export function checkVocabulary({ appRoot = APP_ROOT, modules = VOCABULARY_MODULES } = {}) {
  const stays = readVocabularyStays(appRoot)
  const stayKeys = new Set(stays.entries.map((entry) => entry.key))
  const errors = [...stays.errors]
  const coverage = []
  const inventoryKeys = new Set()
  const modulesDir = path.join(appRoot, 'src', 'modules')
  for (const id of fs.readdirSync(modulesDir).sort()) {
    const catalogs = {}
    for (const locale of LOCALES) {
      const file = path.join('src', 'modules', id, 'i18n', `${locale}.json`)
      catalogs[locale] = fs.existsSync(path.join(appRoot, file)) ? readCatalog(appRoot, file) : {}
    }
    for (const key of vocabularyInventory(catalogs.pl, catalogs.en)) inventoryKeys.add(key)
    if (modules && !modules.includes(id)) continue
    const result = checkVocabularyCatalogs(id, catalogs, stayKeys)
    errors.push(...result.errors)
    // A module without inventory keys reports no coverage row.
    if (result.inventory > 0) coverage.push({ module: id, inventory: result.inventory, covered: result.covered })
  }
  for (const entry of stays.entries) {
    if (entry.key && !inventoryKeys.has(entry.key)) errors.push(`${VOCABULARY_STAYS_FILE}: the entry "${entry.key}" names no inventory key; remove it`)
  }
  return { errors, coverage }
}

const readCatalog = (appRoot, file) => JSON.parse(fs.readFileSync(path.join(appRoot, file), 'utf8'))

// The English catalog beside a Polish one (`…/pl.json` → `…/en.json`), or none.
function englishBeside(appRoot, file) {
  const english = path.join(path.dirname(file), 'en.json')
  return fs.existsSync(path.join(appRoot, english)) ? readCatalog(appRoot, english) : {}
}

export function checkGlossary({ appRoot = APP_ROOT } = {}) {
  const matches = []
  let catalogsChecked = 0
  for (const locale of LOCALES) {
    const terms = RETIRED_TERMS.filter((term) => term.locale === locale)
    for (const file of catalogFiles(appRoot, locale)) {
      catalogsChecked += 1
      const english = locale === 'pl' ? englishBeside(appRoot, file) : {}
      matches.push(...findRetiredTerms(file, readCatalog(appRoot, file), terms, english))
    }
  }
  const allowList = readAllowList(appRoot)
  const vocabulary = checkVocabulary({ appRoot })
  return {
    catalogsChecked,
    coverage: vocabulary.coverage,
    errors: [...allowList.errors, ...applyAllowList(matches, allowList.entries), ...vocabulary.errors],
  }
}

export function runCli({ appRoot, log = console.log, error = console.error }) {
  const result = checkGlossary({ appRoot })
  for (const problem of result.errors) error(`glossary:check: ${problem}`)
  for (const row of result.coverage) {
    log(`glossary:check: vocabulary variants of ${row.module}: ${String(row.covered)}/${String(row.inventory)} key(s)`)
  }
  log(`glossary:check: ${String(result.catalogsChecked)} Polish and English catalog(s), ${String(result.errors.length)} problem(s)`)
  return result.errors.length > 0 ? 1 : 0
}

/* node:coverage ignore next 3 */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = runCli({})
}
