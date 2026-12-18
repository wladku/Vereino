// `vocabularyT` (section vocabulary spec *Proposed Solution* 5, REQ-SV05; #1680): a translator that reads the variant
// `<key>__<vocabulary>` of a catalogue key and falls back to the base key, which is today's text. A page that belongs
// to one section passes that section's vocabulary; other pages pass the club's or the person's. The platform translator
// answers `dict[key] ?? fallback ?? key`, so the variant is asked for WITHOUT the call site's fallback string: with it,
// a missing variant would answer the fallback instead of the base text. Takes `t` as an argument, so this package
// imports no platform client source.
import { isVocabularyId, vocabularyT, type VocabularyId } from '@vereino/core'

// `vocabularyT` moved to `@vereino/core` (phase 3, #1683) so the server's e-mails and push messages use the same rule;
// re-exported here for the pages.
export { vocabularyT }
export type { VocabularyTranslate, VocabularyTranslateParams } from '@vereino/core'

/** The answer of `GET /api/club_core/vocabulary` (section vocabulary spec DD-SV05). */
export type VocabularyMap = {
  club: VocabularyId
  sections: readonly { sectionId: string; vocabulary: VocabularyId }[]
  person: { coach: VocabularyId; participant: VocabularyId }
}

const isVocabulary = (value: unknown): value is VocabularyId => isVocabularyId(value)

/** The map from a response body, or `null` when the body is not one (a refused or malformed answer). */
export function parseVocabularyMap(value: unknown): VocabularyMap | null {
  if (!value || typeof value !== 'object') return null
  const body = value as { club?: unknown; sections?: unknown; person?: { coach?: unknown; participant?: unknown } }
  if (!isVocabulary(body.club) || !Array.isArray(body.sections)) return null
  if (!isVocabulary(body.person?.coach) || !isVocabulary(body.person.participant)) return null
  const sections = body.sections.flatMap((row: { sectionId?: unknown; vocabulary?: unknown } | null) =>
    row && typeof row.sectionId === 'string' && isVocabulary(row.vocabulary)
      ? [{ sectionId: row.sectionId, vocabulary: row.vocabulary }]
      : [],
  )
  return { club: body.club, sections, person: { coach: body.person.coach, participant: body.person.participant } }
}

/**
 * The words of a page that belongs to one section: the section's from the map, the club's for a section the map does
 * not list, and `null` (the base texts) while the map is unknown — pending or failed (J-SV01 step 5).
 */
export function sectionVocabulary(
  map: VocabularyMap | null,
  sectionId: string | null | undefined,
): VocabularyId | null {
  if (!map) return null
  return map.sections.find((row) => row.sectionId === sectionId)?.vocabulary ?? map.club
}

/**
 * The words of a club-wide screen (REQ-SV03; #1682): the club's vocabulary from the map, `null` (the base texts) while
 * the map is unknown.
 */
export function clubVocabularyOf(map: VocabularyMap | null): VocabularyId | null {
  return map ? map.club : null
}

/**
 * The words of a label about the signed-in person's own role across the club (REQ-SV04; #1682), such as the member
 * context "jako trener": the person's vocabulary for that role, `null` (the base texts) while the map is unknown.
 */
export function personVocabularyOf(map: VocabularyMap | null, role: 'coach' | 'participant'): VocabularyId | null {
  return map ? map.person[role] : null
}

/** The app's API client (the platform `apiCall`), passed in by the pages. */
export type VocabularyApiCall = (url: string, init?: RequestInit) => Promise<{ ok: boolean; result?: unknown }>

export const VOCABULARY_ROUTE = '/api/club_core/vocabulary'

export type VocabularyStore = {
  /** The map, or `null` while unknown (pending or failed). A stable reference between changes. */
  snapshot: () => VocabularyMap | null
  subscribe: (listener: () => void) => () => void
  /** Starts the read unless one is running or the map is cached; a failed read keeps nothing, so the next asks again. */
  load: () => void
  /**
   * Reads the map again although it is cached (after the club changed an override, REQ-SV11; #1740); the cached map
   * stays until the new one arrives, and a failed read keeps it. Nothing starts while a read is running.
   */
  reload: () => void
}

export function createVocabularyStore(read: () => Promise<VocabularyMap | null>): VocabularyStore {
  const listeners = new Set<() => void>()
  let map: VocabularyMap | null = null
  let running = false
  const settle = (value: VocabularyMap | null) => {
    running = false
    if (!value) return
    map = value
    for (const listener of listeners) listener()
  }
  const start = () => {
    if (running) return
    running = true
    void Promise.resolve()
      .then(read)
      .then(settle, () => {
        settle(null)
      })
  }
  return {
    snapshot: () => map,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    load: () => {
      if (!map) start()
    },
    reload: start,
  }
}

/**
 * The read over the route; a refused or malformed answer is `null`. A silent background read, so a 401 or 403 never
 * sends the visitor anywhere: on a sessionless page (an order link, a public library outline) the platform client would
 * otherwise redirect to the sign-in page (lesson `optional-session-page-disables-401-redirect`; #1682).
 */
export const VOCABULARY_READ_HEADERS: Readonly<Record<string, string>> = {
  'x-om-unauthorized-redirect': '0',
  'x-om-forbidden-redirect': '0',
}

export function vocabularyReadOver(call: VocabularyApiCall): () => Promise<VocabularyMap | null> {
  return async () => {
    const answer = await call(VOCABULARY_ROUTE, { method: 'GET', headers: { ...VOCABULARY_READ_HEADERS } })
    return answer.ok ? parseVocabularyMap(answer.result) : null
  }
}

// Not tied to a user: it never outlives a sign-out (a full page load), as the member navigation features store. On the
// server it is created but never loaded (effects do not run there), so no answer is shared across requests.
let sharedStore: VocabularyStore | null = null

/** The one store of the page, created over the first caller's client. */
export function sharedVocabularyStore(call: VocabularyApiCall): VocabularyStore {
  sharedStore ??= createVocabularyStore(vocabularyReadOver(call))
  return sharedStore
}

/**
 * Reads the page's map again after a save that changes it (the section or club-wide words, REQ-SV11; #1740), so the
 * page and the next client-side navigation speak the new words; nothing happens before the first read.
 */
export function reloadVocabulary(): void {
  sharedStore?.reload()
}

/**
 * The effect that starts the read once a component mounts; `enabled: false` reads nothing (a component inside a
 * `VocabularyScope` that already names the words, such as a sessionless page's base-text scope, where the route would
 * answer 401 and the client would send the visitor to the sign-in page; #1682).
 */
export function vocabularyLoadEffect(store: VocabularyStore, enabled = true): () => void {
  return () => {
    if (enabled) store.load()
  }
}

/** The server snapshot: the base texts. */
export function serverVocabularySnapshot(): VocabularyMap | null {
  return null
}
