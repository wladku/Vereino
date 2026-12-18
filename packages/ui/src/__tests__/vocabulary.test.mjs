// TEST-SV01 (browser part) of the section vocabulary spec (#1680): vocabularyT reads the variant and falls back to the
// base key, never to the call site's fallback string while the base key exists.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { vocabularyT } from '../i18n/vocabulary.ts'

// The platform translator's rule: dict[key] ?? fallback ?? key, with {param} replaced.
function translator(dict) {
  return (key, fallbackOrParams, params) => {
    const fallback = typeof fallbackOrParams === 'string' ? fallbackOrParams : undefined
    const values = typeof fallbackOrParams === 'string' ? params : fallbackOrParams
    const template = dict[key] ?? fallback ?? key
    return values
      ? template.replace(/\{(\w+)\}/g, (match, name) => (name in values ? String(values[name]) : match))
      : template
  }
}

const dict = {
  'm.coach': 'Trener',
  'm.coach__instruction': 'Instruktor',
  'm.cancelled': 'Odwołany przez: {name} (trener)',
  'm.cancelled__classes': 'Odwołany przez: {name} (prowadzący)',
  'm.count.few': '{count} zawodników',
  'm.count.few__instruction': '{count} uczestników',
}
const t = translator(dict)

test('sport and a missing vocabulary are the base translator itself', () => {
  assert.equal(vocabularyT(t, 'sport'), t)
  assert.equal(vocabularyT(t, null), t)
  assert.equal(vocabularyT(t, undefined), t)
})

test('a vocabulary reads its variant, with or without params and fallback', () => {
  const instruction = vocabularyT(t, 'instruction')
  assert.equal(instruction('m.coach'), 'Instruktor')
  assert.equal(instruction('m.coach', 'Coach'), 'Instruktor')
  assert.equal(instruction('m.count.few', { count: 3 }), '3 uczestników')
  const classes = vocabularyT(t, 'classes')
  assert.equal(classes('m.cancelled', 'Cancelled by {name}', { name: 'Anna' }), 'Odwołany przez: Anna (prowadzący)')
})

test('a missing variant falls back to the base text, not to the call site fallback, and keeps the params', () => {
  const classes = vocabularyT(t, 'classes')
  assert.equal(classes('m.coach', 'Coach (fallback)'), 'Trener')
  assert.equal(classes('m.count.few', { count: 5 }), '5 zawodników')
  assert.equal(vocabularyT(t, 'instruction')('m.cancelled', 'x', { name: 'Ola' }), 'Odwołany przez: Ola (trener)')
})

test('a key missing everywhere answers the call site fallback, else the key, as the platform does', () => {
  const instruction = vocabularyT(t, 'instruction')
  assert.equal(instruction('m.unknown', 'Fallback'), 'Fallback')
  assert.equal(instruction('m.unknown'), 'm.unknown')
})

// The browser map (DD-SV05): parsing, the section rule and the shared store.
import {
  VOCABULARY_ROUTE,
  createVocabularyStore,
  parseVocabularyMap,
  reloadVocabulary,
  sectionVocabulary,
  serverVocabularySnapshot,
  sharedVocabularyStore,
  vocabularyLoadEffect,
  vocabularyReadOver,
} from '../i18n/vocabulary.ts'

const MAP = {
  club: 'classes',
  sections: [
    { sectionId: 's-football', vocabulary: 'sport' },
    { sectionId: 's-swimming', vocabulary: 'instruction' },
  ],
  person: { coach: 'classes', participant: 'instruction' },
}

test('parseVocabularyMap keeps a well-formed answer, drops malformed rows and refuses anything else', () => {
  assert.deepEqual(parseVocabularyMap(MAP), MAP)
  assert.deepEqual(
    parseVocabularyMap({
      ...MAP,
      sections: [null, { sectionId: 1, vocabulary: 'sport' }, { sectionId: 'x', vocabulary: 'chess' }, MAP.sections[0]],
    }).sections,
    [MAP.sections[0]],
  )
  for (const body of [
    null,
    'map',
    {},
    { ...MAP, club: 'chess' },
    { ...MAP, sections: {} },
    { ...MAP, person: undefined },
    { ...MAP, person: { coach: 'sport' } },
  ]) {
    assert.equal(parseVocabularyMap(body), null)
  }
})

test("sectionVocabulary answers the section's words, the club's for an unlisted section and null without a map", () => {
  assert.equal(sectionVocabulary(MAP, 's-swimming'), 'instruction')
  assert.equal(sectionVocabulary(MAP, 's-football'), 'sport')
  assert.equal(sectionVocabulary(MAP, 's-hidden'), 'classes')
  assert.equal(sectionVocabulary(MAP, null), 'classes')
  assert.equal(sectionVocabulary(null, 's-swimming'), null)
})

const tick = () => new Promise((resolve) => setImmediate(resolve))

test('the store reads once, notifies its listeners and keeps the map', async () => {
  let reads = 0
  const store = createVocabularyStore(async () => {
    reads += 1
    return MAP
  })
  const seen = []
  const unsubscribe = store.subscribe(() => seen.push(store.snapshot()))
  assert.equal(store.snapshot(), null)
  store.load()
  store.load()
  await tick()
  assert.equal(reads, 1)
  assert.deepEqual(seen, [MAP])
  store.load()
  await tick()
  assert.equal(reads, 1)
  unsubscribe()
})

test('a failed or refused read keeps nothing, so the next load asks again', async () => {
  const answers = [Promise.reject(new Error('offline')), Promise.resolve(null), Promise.resolve(MAP)]
  let reads = 0
  const store = createVocabularyStore(() => answers[reads++])
  store.load()
  await tick()
  assert.equal(store.snapshot(), null)
  store.load()
  await tick()
  assert.equal(store.snapshot(), null)
  store.load()
  await tick()
  assert.equal(store.snapshot(), MAP)
  assert.equal(reads, 3)
})

test('reload reads a cached map again, keeps it on a failure and starts nothing while a read runs (#1740)', async () => {
  const club = { ...MAP, club: 'sport' }
  // Lazy answers: a rejected promise made ahead of its read would be reported as unhandled.
  const answers = [async () => MAP, async () => Promise.reject(new Error('offline')), async () => club]
  let reads = 0
  const store = createVocabularyStore(() => answers[reads++]())
  const seen = []
  store.subscribe(() => seen.push(store.snapshot()))
  store.load()
  store.reload()
  await tick()
  assert.equal(reads, 1)
  assert.equal(store.snapshot(), MAP)
  store.reload()
  await tick()
  assert.equal(store.snapshot(), MAP)
  store.reload()
  await tick()
  assert.equal(store.snapshot(), club)
  assert.equal(reads, 3)
  assert.deepEqual(seen, [MAP, club])
})

test('reloading before the page has a store does nothing', () => {
  assert.doesNotThrow(() => {
    reloadVocabulary()
  })
})

test('the read calls the route and parses only an ok answer', async () => {
  const calls = []
  const ok = vocabularyReadOver(async (url, init) => {
    calls.push([url, init.method, init.headers])
    return { ok: true, result: MAP }
  })
  assert.deepEqual(await ok(), MAP)
  // A silent read: a 401 or 403 on a sessionless page never redirects to the sign-in page (#1682).
  assert.deepEqual(calls, [
    [VOCABULARY_ROUTE, 'GET', { 'x-om-unauthorized-redirect': '0', 'x-om-forbidden-redirect': '0' }],
  ])
  assert.equal(await vocabularyReadOver(async () => ({ ok: false, result: MAP }))(), null)
})

test('the shared store is one per page, the effect loads it and the server snapshot is null', async () => {
  const call = async () => ({ ok: true, result: MAP })
  const store = sharedVocabularyStore(call)
  assert.equal(
    sharedVocabularyStore(async () => ({ ok: false })),
    store,
  )
  vocabularyLoadEffect(store, false)()
  await tick()
  assert.equal(store.snapshot(), null)
  vocabularyLoadEffect(store)()
  await tick()
  assert.deepEqual(store.snapshot(), MAP)
  // A save that changes the words reads the shared map again (#1740).
  reloadVocabulary()
  await tick()
  assert.deepEqual(store.snapshot(), MAP)
  assert.equal(serverVocabularySnapshot(), null)
})

test('useVocabulary renders the base texts (null) on the server', async () => {
  const React = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const { useVocabulary } = await import('../i18n/use-vocabulary.tsx')
  function Probe() {
    const map = useVocabulary(async () => ({ ok: true, result: MAP }))
    return React.createElement('span', null, map === null ? 'base' : map.club)
  }
  assert.equal(renderToStaticMarkup(React.createElement(Probe)), '<span>base</span>')
})

test('useVocabularyT reads the variants of the enclosing VocabularyScope and the base texts outside one', async () => {
  const React = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const { VocabularyScope, useVocabularyT } = await import('../i18n/use-vocabulary.tsx')
  function Label() {
    return React.createElement('i', null, useVocabularyT(t)('m.coach'))
  }
  const scoped = (vocabulary) =>
    renderToStaticMarkup(React.createElement(VocabularyScope, { vocabulary }, React.createElement(Label)))
  assert.equal(scoped('instruction'), '<i>Instruktor</i>')
  assert.equal(scoped(null), '<i>Trener</i>')
  assert.equal(renderToStaticMarkup(React.createElement(Label)), '<i>Trener</i>')
})

test('SectionVocabularyScope renders the base texts until the map answers (server render)', async () => {
  const React = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const { SectionVocabularyScope, useVocabularyT } = await import('../i18n/use-vocabulary.tsx')
  function Label() {
    return React.createElement('i', null, useVocabularyT(t)('m.coach'))
  }
  const html = renderToStaticMarkup(
    React.createElement(
      SectionVocabularyScope,
      { call: async () => ({ ok: true, result: MAP }), sectionId: 's-swimming' },
      React.createElement(Label),
    ),
  )
  assert.equal(html, '<i>Trener</i>')
})

test("clubVocabularyOf and personVocabularyOf answer the club's and the person's words, null without a map (#1682)", async () => {
  const { clubVocabularyOf, personVocabularyOf } = await import('../i18n/vocabulary.ts')
  assert.equal(clubVocabularyOf(MAP), MAP.club)
  assert.equal(clubVocabularyOf(null), null)
  assert.equal(personVocabularyOf(MAP, 'coach'), MAP.person.coach)
  assert.equal(personVocabularyOf(MAP, 'participant'), MAP.person.participant)
  assert.equal(personVocabularyOf(null, 'coach'), null)
})

test('ClubVocabularyScope renders the base texts until the map answers (server render)', async () => {
  const React = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const { ClubVocabularyScope, useVocabularyT } = await import('../i18n/use-vocabulary.tsx')
  function Label() {
    return React.createElement('i', null, useVocabularyT(t)('m.coach'))
  }
  const html = renderToStaticMarkup(
    React.createElement(
      ClubVocabularyScope,
      { call: async () => ({ ok: true, result: MAP }) },
      React.createElement(Label),
    ),
  )
  assert.equal(html, '<i>Trener</i>')
})

test('useClubVocabularyT renders the base texts until the map answers (server render)', async () => {
  const React = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const { useClubVocabularyT } = await import('../i18n/use-vocabulary.tsx')
  function Label() {
    return React.createElement('i', null, useClubVocabularyT(t, async () => ({ ok: true, result: MAP }))('m.coach'))
  }
  assert.equal(renderToStaticMarkup(React.createElement(Label)), '<i>Trener</i>')
  const { VocabularyScope } = await import('../i18n/use-vocabulary.tsx')
  const scoped = (vocabulary) =>
    renderToStaticMarkup(React.createElement(VocabularyScope, { vocabulary }, React.createElement(Label)))
  // An enclosing scope wins over the club's words, a pending one (null) keeps the base texts.
  assert.equal(scoped('instruction'), '<i>Instruktor</i>')
  assert.equal(scoped(null), '<i>Trener</i>')
})
