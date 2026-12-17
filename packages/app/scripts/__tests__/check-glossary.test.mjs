// TEST-N10 of the navigation spec — the glossary check (#257; Polish and English catalogs and term pairs: #494).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import {
  ALLOW_LIST_FILE,
  DEFAULT_WORD_PATTERNS,
  LOCALES,
  RETIRED_TERMS,
  VARIANT_VOCABULARIES,
  VOCABULARY_MODULES,
  VOCABULARY_STAYS_FILE,
  applyAllowList,
  catalogFiles,
  checkGlossary,
  checkVocabulary,
  checkVocabularyCatalogs,
  findRetiredTerms,
  readAllowList,
  readVocabularyStays,
  runCli,
  variantBase,
  vocabularyInventory,
} from '../check-glossary.mjs'
import { VARIANT_VOCABULARY_IDS, VOCABULARY_WORDS } from '../../../core/src/vocabulary.ts'

const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-glossary-'))
after(() => fs.rmSync(fixtureRoot, { recursive: true, force: true }))

// Writes an app root with the given Polish and English module catalogs ({ moduleId: catalog }), app catalog and
// allow-list.
function writeApp(name, { modules = {}, enModules = {}, app, allowList } = {}) {
  const appRoot = path.join(fixtureRoot, name)
  fs.mkdirSync(path.join(appRoot, 'src', 'modules', 'no_catalog'), { recursive: true })
  for (const [locale, catalogs] of [
    ['pl', modules],
    ['en', enModules],
  ]) {
    for (const [id, catalog] of Object.entries(catalogs)) {
      fs.mkdirSync(path.join(appRoot, 'src', 'modules', id, 'i18n'), { recursive: true })
      fs.writeFileSync(path.join(appRoot, 'src', 'modules', id, 'i18n', `${locale}.json`), JSON.stringify(catalog))
    }
  }
  if (app) {
    fs.mkdirSync(path.join(appRoot, 'src', 'i18n'), { recursive: true })
    fs.writeFileSync(path.join(appRoot, 'src', 'i18n', 'pl.json'), JSON.stringify(app))
  }
  if (allowList) {
    fs.mkdirSync(path.join(appRoot, 'scripts'), { recursive: true })
    fs.writeFileSync(path.join(appRoot, ALLOW_LIST_FILE), JSON.stringify(allowList))
  }
  return appRoot
}

const patterns = (matches) => matches.map((match) => [match.key, match.pattern])

const SESSION_PAIR = 'zaję(?:cia|ć|ciach|ciom|ciami)(?!\\p{L})'

test('the rules are the ones of the spec, per locale', () => {
  assert.deepEqual(LOCALES, ['pl', 'en'])
  const byLocale = (locale) => RETIRED_TERMS.filter((term) => term.locale === locale).map((term) => term.pattern)
  assert.deepEqual(byLocale('pl'), [
    'wnios',
    'zdarze',
    'stawk\\p{L}* najmu',
    'zamówieni\\p{L}* grupow',
    'niestawieni',
    'obiekt',
    'składk\\p{L}* i zniżk',
    'harmonogram',
    '^grupy$',
    'wiadomości',
    'płatności',
    'obiekty',
    SESSION_PAIR,
    'trener',
    'spodziewan',
  ])
  assert.deepEqual(byLocale('en'), ['sparring', 'schedule', '^groups$', 'messages', 'payments', 'facilities'])
  assert.equal(RETIRED_TERMS.length, 21)
})

test('findRetiredTerms finds every pattern in its scope, case-insensitively', () => {
  const catalog = {
    'facilities.requests.create': 'Złóż WNIOSEK',
    'facilities.records.incident': 'Zgłoś zdarzenie',
    'facilities.rates.title': 'Stawki najmu',
    'payments.orders.title': 'Zamówienia grupowe',
    'facilities.rentals.status.no_show': 'Niestawienie się',
    'club_core.places.title': 'Obiekty',
    'activities.nav.group': 'Harmonogram',
    'facilities.count': { one: 'not a string' },
  }
  const polish = RETIRED_TERMS.filter((term) => term.locale === 'pl')
  assert.deepEqual(patterns(findRetiredTerms('pl.json', catalog, polish)), [
    ['facilities.requests.create', 'wnios'],
    ['facilities.records.incident', 'zdarze'],
    ['facilities.rates.title', 'stawk\\p{L}* najmu'],
    ['payments.orders.title', 'zamówieni\\p{L}* grupow'],
    ['facilities.rentals.status.no_show', 'niestawieni'],
    ['club_core.places.title', 'obiekt'],
    ['activities.nav.group', 'harmonogram'],
  ])
  const [first] = findRetiredTerms('a/pl.json', catalog, polish)
  assert.deepEqual(first, {
    file: 'a/pl.json',
    key: 'facilities.requests.create',
    pattern: 'wnios',
    replacement: 'zgłoszenie',
    value: 'Złóż WNIOSEK',
  })
})

test('findRetiredTerms finds the menu group names the mockup retired, in both locales', () => {
  const polish = RETIRED_TERMS.filter((term) => term.locale === 'pl')
  const english = RETIRED_TERMS.filter((term) => term.locale === 'en')
  assert.deepEqual(
    patterns(
      findRetiredTerms(
        'pl.json',
        {
          'groups.nav.group': 'Grupy',
          'communication.nav.group': 'Wiadomości',
          'payments.nav.group': 'Płatności',
          'facilities.nav.group': 'Obiekty',
          'club_core.publication.blocks.prices.help': 'Składki i zniżki; widoczne później.',
          'groups.club.nav.groups': 'Grupy',
          'payments.club.nav.payments': 'Płatności',
        },
        polish,
      ),
    ),
    [
      ['groups.nav.group', '^grupy$'],
      ['communication.nav.group', 'wiadomości'],
      ['payments.nav.group', 'płatności'],
      ['facilities.nav.group', 'obiekty'],
      ['club_core.publication.blocks.prices.help', 'składk\\p{L}* i zniżk'],
    ],
  )
  assert.deepEqual(
    patterns(
      findRetiredTerms(
        'en.json',
        {
          'activities.nav.group': 'Schedule',
          'groups.nav.group': 'Groups',
          'communication.nav.group': 'Messages',
          'payments.nav.group': 'Payments',
          'facilities.nav.group': 'Facilities',
          'club_core.public.events.type.sparring': 'Sparring',
          'groups.club.nav.groups': 'Groups',
          'facilities.places.title': 'Facilities',
        },
        english,
      ),
    ),
    [
      ['activities.nav.group', 'schedule'],
      ['groups.nav.group', '^groups$'],
      ['communication.nav.group', 'messages'],
      ['payments.nav.group', 'payments'],
      ['facilities.nav.group', 'facilities'],
      ['club_core.public.events.type.sparring', 'sparring'],
    ],
  )
  assert.deepEqual(
    findRetiredTerms('pl.json', { 'groups.nav.group': 'Zajęcia', 'facilities.nav.group': 'Obiekt' }, polish),
    [],
  )
})

test('findRetiredTerms applies a term pair only where the English value of the key names the thing', () => {
  const polish = RETIRED_TERMS.filter((term) => term.locale === 'pl')
  const catalog = {
    'activities.club.edit.title': 'Edycja zajęć',
    'activities.club.edit.saved': 'Zajęcia zapisane.',
    'activities.types.classes': 'Zajęcia',
    'activities.substitutions.busy': 'Zajęty: {session}',
    'groups.kind.help': 'grupa zajęciowa',
    'activities.clubEvents.part.columns.coach': 'Trener',
    'activities.clubEvents.part.changeCoach': 'Zmień trenera',
    'people.leaving.handOver.unassigned': 'Zostaw bez trenera',
    'people.roles.role.coach': 'Trener',
    'activities.club.nav.contextCoach': 'jako trener',
    'activities.fields.coach': 'Trener',
    'activities.missing.english.coach': 'Trener',
    'activities.club.declaration.expected': 'Spodziewany',
    'activities.club.weather.hint': 'Spodziewany deszcz',
  }
  const english = {
    'activities.club.edit.title': 'Edit session',
    'activities.club.edit.saved': 'Session saved.',
    'activities.types.classes': 'Classes',
    'activities.substitutions.busy': 'Busy: {session}',
    'groups.kind.help': 'a class group (sessions)',
    'activities.clubEvents.part.columns.coach': 'Coach',
    'activities.clubEvents.part.changeCoach': 'Change coach',
    'people.leaving.handOver.unassigned': 'Leave unassigned',
    'people.roles.role.coach': 'Coach',
    'activities.club.nav.contextCoach': 'as coach',
    'activities.fields.coach': { one: 'not a string' },
    'activities.club.declaration.expected': 'Expected',
    'activities.club.weather.hint': 'Rain likely',
  }
  assert.deepEqual(patterns(findRetiredTerms('pl.json', catalog, polish, english)), [
    ['activities.club.edit.title', SESSION_PAIR],
    ['activities.club.edit.saved', SESSION_PAIR],
    ['activities.clubEvents.part.columns.coach', 'trener'],
    ['activities.clubEvents.part.changeCoach', 'trener'],
    ['people.leaving.handOver.unassigned', 'trener'],
    ['activities.club.declaration.expected', 'spodziewan'],
  ])
  // Without the English catalog no pair applies.
  assert.deepEqual(findRetiredTerms('pl.json', catalog, polish), [])
})

test('findRetiredTerms passes the scoped patterns outside their scope', () => {
  const catalog = {
    'ui.inputs.eventSelect.empty': 'Brak dostępnych zdarzeń',
    'facilities.places.title': 'Obiekty klubu',
    'activities.reports.schedule': 'Harmonogram tygodnia',
    'activities.nav.label': 'Harmonogram',
    'club_core.sections.title': 'Sekcje',
  }
  assert.deepEqual(findRetiredTerms('pl.json', catalog), [])
  assert.deepEqual(findRetiredTerms('pl.json', { 'payments.title': 'Płatności', 'groups.title': 'Grupy' }), [])
})

test('applyAllowList excuses an allow-listed match and reports the others and stale entries', () => {
  const matches = [
    { file: 'pl.json', key: 'a.nav.group', pattern: 'harmonogram', replacement: 'Zajęcia', value: 'Harmonogram' },
    { file: 'pl.json', key: 'b.cta', pattern: 'wnios', replacement: 'zgłoszenie', value: 'Złóż wniosek' },
  ]
  const errors = applyAllowList(matches, [
    { key: 'a.nav.group', pattern: 'harmonogram', reason: 'waits for the shared group key' },
    { key: 'b.cta', pattern: 'zdarze', reason: 'wrong pattern' },
  ])
  assert.deepEqual(errors, [
    `pl.json: "b.cta" uses the retired term /wnios/ ("Złóż wniosek"); write "zgłoszenie" or allow-list the key in ${ALLOW_LIST_FILE}`,
    `${ALLOW_LIST_FILE}: the entry "b.cta" /zdarze/ matches no catalog value; remove it`,
  ])
  assert.deepEqual(applyAllowList([], []), [])
})

test('readAllowList reads the entries and rejects malformed ones', () => {
  assert.deepEqual(readAllowList(writeApp('no-allow-list')), { entries: [], errors: [] })
  const valid = { key: 'a.nav.group', pattern: 'harmonogram', reason: 'r' }
  assert.deepEqual(readAllowList(writeApp('valid-allow-list', { allowList: { entries: [valid] } })), {
    entries: [valid],
    errors: [],
  })
  const malformed = [
    { pattern: 'wnios', reason: 'r' },
    { key: 'k', pattern: 'unknown', reason: 'r' },
    { key: 'k', pattern: 'wnios' },
  ]
  const { errors } = readAllowList(writeApp('malformed-allow-list', { allowList: { entries: malformed } }))
  assert.equal(errors.length, 3)
  assert.match(errors[0], /every entry needs "key", a retired "pattern" and a "reason"/)
  assert.deepEqual(readAllowList(writeApp('no-entries', { allowList: {} })), {
    entries: [],
    errors: [`${ALLOW_LIST_FILE}: "entries" must be an array`],
  })
})

test('catalogFiles lists the module catalogs of a locale in order, then the application catalog', () => {
  const appRoot = writeApp('catalogs', { modules: { people: {}, club_core: {} }, enModules: { people: {} }, app: {} })
  assert.deepEqual(catalogFiles(appRoot), [
    path.join('src', 'modules', 'club_core', 'i18n', 'pl.json'),
    path.join('src', 'modules', 'people', 'i18n', 'pl.json'),
    path.join('src', 'i18n', 'pl.json'),
  ])
  assert.deepEqual(catalogFiles(appRoot, 'en'), [path.join('src', 'modules', 'people', 'i18n', 'en.json')])
  assert.deepEqual(catalogFiles(writeApp('no-app-catalog', { modules: { people: {} } })), [
    path.join('src', 'modules', 'people', 'i18n', 'pl.json'),
  ])
})

test('checkGlossary fails on "Złóż wniosek" outside the allow-list and names the key, the term and the file', () => {
  const appRoot = writeApp('negative', {
    modules: { facilities: { 'facilities.public.cta': 'Złóż wniosek' } },
    app: { 'ui.ok': 'OK' },
  })
  const file = path.join('src', 'modules', 'facilities', 'i18n', 'pl.json')
  assert.deepEqual(checkGlossary({ appRoot }), {
    catalogsChecked: 2,
    coverage: [],
    errors: [
      `${file}: "facilities.public.cta" uses the retired term /wnios/ ("Złóż wniosek"); write "zgłoszenie" or allow-list the key in ${ALLOW_LIST_FILE}`,
    ],
  })
})

test('checkGlossary fails on every case of #494 and names the key: retired English terms and violated pairs', () => {
  const appRoot = writeApp('negative-494', {
    modules: {
      activities: {
        'activities.club.edit.title': 'Edycja zajęć',
        'activities.clubEvents.part.columns.coach': 'Trener',
        'activities.clubEvents.part.changeCoach': 'Zmień trenera',
      },
      people: { 'people.leaving.handOver.unassigned': 'Zostaw bez trenera' },
      club_core: { 'club_core.publication.blocks.prices.help': 'Składki i zniżki; widoczne później.' },
    },
    enModules: {
      activities: {
        'activities.club.edit.title': 'Edit session',
        'activities.clubEvents.part.columns.coach': 'Coach',
        'activities.clubEvents.part.changeCoach': 'Change coach',
      },
      people: { 'people.leaving.handOver.unassigned': 'Leave unassigned' },
      club_core: { 'club_core.public.events.type.sparring': 'Sparring' },
    },
  })
  const result = checkGlossary({ appRoot })
  assert.equal(result.catalogsChecked, 6)
  // The vocabulary rule also reports the activities keys; this test reads the retired-term problems only.
  result.errors = result.errors.filter((error) => error.includes(' uses the retired term '))
  const keys = result.errors.map((error) => error.match(/"([^"]+)" uses/)[1])
  assert.deepEqual(keys, [
    'activities.club.edit.title',
    'activities.clubEvents.part.columns.coach',
    'activities.clubEvents.part.changeCoach',
    'club_core.publication.blocks.prices.help',
    'people.leaving.handOver.unassigned',
    'club_core.public.events.type.sparring',
  ])
  assert.equal(
    result.errors[5],
    `${path.join('src', 'modules', 'club_core', 'i18n', 'en.json')}: "club_core.public.events.type.sparring" uses the retired term /sparring/ ("Sparring"); write "friendly" or allow-list the key in ${ALLOW_LIST_FILE}`,
  )
})

test('checkGlossary passes a clean catalog and an allow-listed retired term', () => {
  const appRoot = writeApp('allowed', {
    modules: { activities: { 'activities.nav.group': 'Harmonogram', 'activities.title': 'Aktywności' } },
    allowList: { entries: [{ key: 'activities.nav.group', pattern: 'harmonogram', reason: 'r' }] },
  })
  assert.deepEqual(checkGlossary({ appRoot }), {
    catalogsChecked: 1,
    coverage: [],
    errors: [],
  })
})

test('checkGlossary reports a malformed allow-list', () => {
  const appRoot = writeApp('bad-list', { modules: { people: {} }, allowList: { entries: [{ key: 'k' }] } })
  assert.equal(checkGlossary({ appRoot }).errors.length, 2)
})

test('runCli prints each problem and returns the exit code', () => {
  const lines = []
  const problems = []
  const clean = writeApp('cli-clean', { modules: { people: { 'people.title': 'Osoby' } } })
  assert.equal(runCli({ appRoot: clean, log: (line) => lines.push(line), error: (line) => problems.push(line) }), 0)
  assert.deepEqual(lines, ['glossary:check: 1 Polish and English catalog(s), 0 problem(s)'])
  const dirty = writeApp('cli-dirty', { modules: { facilities: { 'facilities.x': 'Wniosek' } } })
  assert.equal(runCli({ appRoot: dirty, log: (line) => lines.push(line), error: (line) => problems.push(line) }), 1)
  assert.equal(problems.length, 1)
  assert.match(problems[0], /^glossary:check: .*"facilities\.x" uses the retired term \/wnios\//)
})

test('runCli defaults to the console', (t) => {
  const log = t.mock.method(console, 'log', () => {})
  const error = t.mock.method(console, 'error', () => {})
  runCli({ appRoot: writeApp('cli-console', { modules: { facilities: { 'facilities.x': 'Wniosek' } } }) })
  assert.equal(log.mock.callCount(), 1)
  assert.equal(error.mock.callCount(), 1)
})

test('the real catalogs pass', () => {
  assert.deepEqual(checkGlossary().errors, [])
})

// TEST-SV02 of the section vocabulary spec — the vocabulary rule (REQ-SV12; #1680).

test('the vocabulary rule follows the core catalogue and covers every module from phase 2', () => {
  assert.deepEqual(VARIANT_VOCABULARIES, [...VARIANT_VOCABULARY_IDS])
  for (const locale of LOCALES) {
    const pattern = new RegExp(DEFAULT_WORD_PATTERNS[locale], 'iu')
    const words = VOCABULARY_WORDS.sport[locale]
    for (const word of [...words.lead, ...words.member]) assert.match(word, pattern)
    for (const vocabulary of VARIANT_VOCABULARIES) {
      const other = VOCABULARY_WORDS[vocabulary][locale]
      for (const word of [...other.lead, ...other.member]) assert.doesNotMatch(word, pattern)
    }
  }
  assert.equal(VOCABULARY_MODULES, null)
})

test('variantBase splits a variant key and refuses anything else', () => {
  assert.equal(variantBase('a.b.few__classes'), 'a.b.few')
  assert.equal(variantBase('a.b__instruction'), 'a.b')
  assert.equal(variantBase('a.b'), null)
  assert.equal(variantBase('a.b__sport'), null)
  assert.equal(variantBase('__classes'), null)
})

test('vocabularyInventory takes Polish or English default words as whole words, never placeholders or variants', () => {
  const pl = {
    'm.a': 'Trener grupy',
    'm.b': 'Zawodniczki',
    'm.c': 'Prowadzący',
    'm.d': 'Zastąpi: {coach}',
    'm.e': 'Termin',
    'm.a__classes': 'Prowadzący grupy',
    'm.f': 3,
  }
  const en = { 'm.c': 'Coach', 'm.d': '{name} for {coach}', 'm.e': 'Coaching and multiplayer', 'm.g': 'Players' }
  assert.deepEqual(vocabularyInventory(pl, en), ['m.a', 'm.b', 'm.c', 'm.g'])
})

test('checkVocabularyCatalogs needs every variant in both locales, a base for every variant and no default word in it', () => {
  const full = (key, plText, enText) => ({
    pl: { [key]: plText, [`${key}__instruction`]: 'Instruktor', [`${key}__classes`]: 'Prowadzący' },
    en: { [key]: enText, [`${key}__instruction`]: 'Instructor', [`${key}__classes`]: 'Instructor' },
  })
  const ok = full('m.coach', 'Trener', 'Coach')
  assert.deepEqual(checkVocabularyCatalogs('m', ok), { errors: [], inventory: 1, covered: 1 })

  const missing = { pl: { 'm.coach': 'Trener', 'm.coach__instruction': 'Instruktor' }, en: { 'm.coach': 'Coach' } }
  const result = checkVocabularyCatalogs('m', missing)
  assert.equal(result.covered, 0)
  assert.deepEqual(result.errors, [
    `m: "m.coach" names the default words for people and lacks the variant(s) pl:m.coach__classes, en:m.coach__instruction, en:m.coach__classes; write whole-sentence variants or list it in ${VOCABULARY_STAYS_FILE}`,
  ])

  assert.deepEqual(checkVocabularyCatalogs('m', missing, new Set(['m.coach'])), {
    errors: [],
    inventory: 0,
    covered: 0,
  })

  const orphanAndDefault = {
    pl: { 'm.gone__classes': 'Prowadzący', ...full('m.coach', 'Trener', 'Coach').pl, 'm.coach__classes': 'Trener' },
    en: { ...full('m.coach', 'Trener', 'Coach').en, 'm.coach__instruction': 'The coach' },
  }
  assert.deepEqual(checkVocabularyCatalogs('m', orphanAndDefault).errors, [
    'm: the variant "m.gone__classes" (pl) has no base key "m.gone"; remove it',
    'm: the variant "m.coach__classes" (pl) uses a default word for people ("Trener")',
    'm: the variant "m.coach__instruction" (en) uses a default word for people ("The coach")',
  ])
})

// Writes an app root with module catalogs in both locales and an optional stays file.
function writeVocabularyApp(name, { modules = {}, stays } = {}) {
  const appRoot = writeApp(name, {
    modules: Object.fromEntries(Object.entries(modules).map(([id, catalogs]) => [id, catalogs.pl])),
    enModules: Object.fromEntries(Object.entries(modules).map(([id, catalogs]) => [id, catalogs.en])),
  })
  if (stays !== undefined) {
    fs.mkdirSync(path.join(appRoot, 'scripts'), { recursive: true })
    fs.writeFileSync(path.join(appRoot, VOCABULARY_STAYS_FILE), JSON.stringify(stays))
  }
  return appRoot
}

test('readVocabularyStays reads the entries and rejects malformed ones', () => {
  assert.deepEqual(readVocabularyStays(writeVocabularyApp('stays-none')), { entries: [], errors: [] })
  assert.deepEqual(readVocabularyStays(writeVocabularyApp('stays-object', { stays: { entries: {} } })), {
    entries: [],
    errors: [`${VOCABULARY_STAYS_FILE}: "entries" must be an array`],
  })
  const bad = readVocabularyStays(
    writeVocabularyApp('stays-bad', { stays: { entries: [{ key: 'k' }, { reason: 'r' }] } }),
  )
  assert.equal(bad.entries.length, 2)
  assert.deepEqual(bad.errors, [
    `${VOCABULARY_STAYS_FILE}: every entry needs "key" and "reason" ({"key":"k"})`,
    `${VOCABULARY_STAYS_FILE}: every entry needs "key" and "reason" ({"reason":"r"})`,
  ])
})

test('checkVocabulary checks the listed modules, prints coverage and fails a stale stays entry', () => {
  const appRoot = writeVocabularyApp('vocabulary', {
    modules: {
      activities: { pl: { 'activities.coach': 'Trener', 'activities.audit.x': 'Trener' }, en: {} },
      people: { pl: { 'people.coach': 'Trener' }, en: { 'people.coach': 'Coach' } },
      lonely: { pl: {}, en: { 'lonely.coach': 'Coach' } },
    },
    stays: {
      entries: [
        { key: 'activities.audit.x', reason: 'audit' },
        { key: 'people.coach', reason: 'later' },
        { key: 'activities.gone', reason: 'stale' },
        { reason: 'no key' },
      ],
    },
  })
  fs.rmSync(path.join(appRoot, 'src', 'modules', 'lonely', 'i18n', 'pl.json'))
  const result = checkVocabulary({ appRoot, modules: ['activities', 'lonely', 'absent'] })
  assert.deepEqual(result.coverage, [
    { module: 'activities', inventory: 1, covered: 0 },
    { module: 'lonely', inventory: 1, covered: 0 },
  ])
  assert.deepEqual(
    result.errors.map((problem) => problem.split(' ')[0] + ' ' + problem.split(' ')[1]),
    [
      `${VOCABULARY_STAYS_FILE}: every`,
      'activities: "activities.coach"',
      'lonely: "lonely.coach"',
      `${VOCABULARY_STAYS_FILE}: the`,
    ],
  )
  assert.match(result.errors.at(-1), /"activities\.gone" names no inventory key/)
})

test('runCli prints the variant coverage of every covered module', () => {
  const lines = []
  const appRoot = writeVocabularyApp('cli-vocabulary', {
    modules: {
      groups: {
        pl: {
          'groups.coach': 'Trener',
          'groups.coach__instruction': 'Instruktor',
          'groups.coach__classes': 'Prowadzący',
        },
        en: {
          'groups.coach': 'Coach',
          'groups.coach__instruction': 'Instructor',
          'groups.coach__classes': 'Instructor',
        },
      },
      lifts: { pl: { 'lifts.title': 'Podwózki' }, en: { 'lifts.title': 'Lifts' } },
    },
  })
  assert.equal(runCli({ appRoot, log: (line) => lines.push(line), error: () => {} }), 0)
  // Every module is checked; a module without inventory keys prints no coverage line.
  assert.deepEqual(lines, [
    'glossary:check: vocabulary variants of groups: 1/1 key(s)',
    'glossary:check: 4 Polish and English catalog(s), 0 problem(s)',
  ])
})
