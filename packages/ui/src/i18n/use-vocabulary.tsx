// `useVocabulary` (section vocabulary spec *Proposed Solution* 5, J-SV01; #1680): the club's vocabulary map, read once
// per page load from `GET /api/club_core/vocabulary` and shared by every component of the page. `null` until it
// answers, and after a failed read, so the page renders the base texts (today's words) and the next page load asks
// again. The app passes its API client (the platform `apiCall`), so this package stays free of the platform's client
// sources.
import * as React from 'react'
import type { VocabularyId } from '@vereino/core'
import {
  clubVocabularyOf,
  sectionVocabulary,
  serverVocabularySnapshot,
  sharedVocabularyStore,
  vocabularyLoadEffect,
  vocabularyT,
  type VocabularyApiCall,
  type VocabularyTranslate,
  type VocabularyMap,
} from '#src/i18n/vocabulary'

export function useVocabulary(call: VocabularyApiCall, enabled = true): VocabularyMap | null {
  const store = sharedVocabularyStore(call)
  React.useEffect(vocabularyLoadEffect(store, enabled), [store, enabled])
  return React.useSyncExternalStore(store.subscribe, store.snapshot, serverVocabularySnapshot)
}

// `undefined` outside any scope; `null` inside a scope whose words are still unknown (base texts).
const VocabularyContext = React.createContext<VocabularyId | null | undefined>(undefined)

/**
 * The words of a section-scoped part of a page (REQ-SV02): every `useVocabularyT` below reads the variants of
 * `vocabulary`; `null` (the map is still unknown, or the page has no section) keeps the base texts.
 */
export function VocabularyScope({
  vocabulary,
  children,
}: {
  vocabulary: VocabularyId | null
  children?: React.ReactNode
}): React.ReactElement {
  return <VocabularyContext.Provider value={vocabulary}>{children}</VocabularyContext.Provider>
}

/**
 * `t` reading the variants of the enclosing `VocabularyScope`; outside a scope, `t` itself. Typed as the translator it
 * is given (the platform `TranslateFn`), whose calls it forwards unchanged.
 */
export function useVocabularyT<T extends VocabularyTranslate>(t: T): T {
  const vocabulary = React.useContext(VocabularyContext) ?? null
  return React.useMemo(() => vocabularyT(t, vocabulary) as T, [t, vocabulary])
}

/** A `VocabularyScope` with the words of one section, read from the vocabulary map (base texts until it answers). */
export function SectionVocabularyScope({
  call,
  sectionId,
  children,
}: {
  call: VocabularyApiCall
  sectionId: string | null | undefined
  children?: React.ReactNode
}): React.ReactElement {
  const map = useVocabulary(call)
  return <VocabularyScope vocabulary={sectionVocabulary(map, sectionId)}>{children}</VocabularyScope>
}

/**
 * A `VocabularyScope` with the club's words (REQ-SV03; #1682), for a club-wide screen or a whole member frame; a
 * section-scoped part inside it sets its own `SectionVocabularyScope`, which wins. Base texts until the map answers.
 */
export function ClubVocabularyScope({
  call,
  children,
}: {
  call: VocabularyApiCall
  children?: React.ReactNode
}): React.ReactElement {
  const map = useVocabulary(call)
  return <VocabularyScope vocabulary={clubVocabularyOf(map)}>{children}</VocabularyScope>
}

/**
 * `t` for a club-wide component (REQ-SV03; #1682) — the people list, payment settings, contracts, a member page: the
 * words of the enclosing `VocabularyScope` (a member frame's club scope, or a section scope it renders in), else the
 * club's words from the map. Base texts until the map answers. Inside a scope it reads no map: a sessionless page
 * (an order link, a public library outline) sets `<VocabularyScope vocabulary={null}>` so nothing asks the route.
 */
export function useClubVocabularyT<T extends VocabularyTranslate>(t: T, call: VocabularyApiCall): T {
  const scoped = React.useContext(VocabularyContext)
  const map = useVocabulary(call, scoped === undefined)
  const vocabulary = scoped === undefined ? clubVocabularyOf(map) : scoped
  return React.useMemo(() => vocabularyT(t, vocabulary) as T, [t, vocabulary])
}
