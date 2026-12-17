// The vocabulary catalogue (section vocabulary spec, D-065, REQ-SV01…SV05; #1680): the words a section uses for the
// person who runs a group and the person in it. Only labels change: role codes, permissions, data and APIs stay. A text
// never puts a noun into a sentence by a placeholder (DD-SV01): each catalogue key `K` of a text that names these
// people has whole-sentence variants `K__instruction` and `K__classes`; `sport` is today's text, the base key itself.
// A missing variant falls back to the base key, so nothing ever shows a raw key.

export const VOCABULARY_IDS = ['sport', 'instruction', 'classes'] as const
export type VocabularyId = (typeof VOCABULARY_IDS)[number]

/** Today's words ("trener / zawodnik"); the base key of every catalogue entry. */
export const DEFAULT_VOCABULARY: VocabularyId = 'sport'

/** The wording of a club-wide screen when the club's sections differ (DD-SV03). */
export const NEUTRAL_VOCABULARY: VocabularyId = 'classes'

/** The vocabularies that have variant keys: every one but the default. */
export const VARIANT_VOCABULARY_IDS: readonly VocabularyId[] = VOCABULARY_IDS.filter((id) => id !== DEFAULT_VOCABULARY)

export type VocabularyWords = {
  /** The person who runs a group, masculine and feminine generic forms. */
  readonly lead: readonly string[]
  /** The person in a group. */
  readonly member: readonly string[]
}

/**
 * The words of each vocabulary per locale (Q-SV01). Used by the glossary check and by documentation, never
 * interpolated into a text (DD-SV01).
 */
export const VOCABULARY_WORDS: Readonly<Record<VocabularyId, Readonly<Record<'pl' | 'en', VocabularyWords>>>> = {
  sport: {
    pl: { lead: ['trener', 'trenerka'], member: ['zawodnik', 'zawodniczka'] },
    en: { lead: ['coach'], member: ['player'] },
  },
  instruction: {
    pl: { lead: ['instruktor', 'instruktorka'], member: ['uczestnik', 'uczestniczka'] },
    en: { lead: ['instructor'], member: ['participant'] },
  },
  classes: {
    pl: { lead: ['prowadzący', 'prowadząca'], member: ['uczestnik', 'uczestniczka'] },
    en: { lead: ['instructor'], member: ['participant'] },
  },
}

/** The separator between a base key (with its plural form, DD-SV04) and the vocabulary of a variant. */
export const VOCABULARY_KEY_SEPARATOR = '__'

/** Whether `value` is a vocabulary of the catalogue. */
export function isVocabularyId(value: unknown): value is VocabularyId {
  return typeof value === 'string' && (VOCABULARY_IDS as readonly string[]).includes(value)
}

/** A stored or received value as a vocabulary; anything unknown is the default (`sport`). */
export function toVocabularyId(value: unknown): VocabularyId {
  return isVocabularyId(value) ? value : DEFAULT_VOCABULARY
}

/** The catalogue key of `baseKey` in `vocabulary`: the base key for `sport`, else `<baseKey>__<vocabulary>`. */
export function vocabularyKey(baseKey: string, vocabulary: VocabularyId): string {
  return vocabulary === DEFAULT_VOCABULARY ? baseKey : `${baseKey}${VOCABULARY_KEY_SEPARATOR}${vocabulary}`
}

/**
 * The base key and vocabulary of a catalogue key: `{ baseKey, vocabulary }` for a variant key, `null` for a key
 * without a known `__<vocabulary>` suffix.
 */
export function parseVocabularyKey(key: string): { baseKey: string; vocabulary: VocabularyId } | null {
  const index = key.lastIndexOf(VOCABULARY_KEY_SEPARATOR)
  if (index <= 0) return null
  const suffix = key.slice(index + VOCABULARY_KEY_SEPARATOR.length)
  if (!isVocabularyId(suffix) || suffix === DEFAULT_VOCABULARY) return null
  return { baseKey: key.slice(0, index), vocabulary: suffix }
}

/** The one vocabulary every entry shares, or `null` when they differ or the list is empty. */
function sharedVocabulary(vocabularies: readonly VocabularyId[]): VocabularyId | null {
  const distinct = new Set(vocabularies)
  const [only] = distinct
  return distinct.size === 1 && only !== undefined ? only : null
}

/**
 * The club's vocabulary (REQ-SV03): the vocabulary all live sections share, the neutral `classes` when they differ,
 * and `sport` for a club without a live section.
 */
export function clubVocabulary(sectionVocabularies: readonly VocabularyId[]): VocabularyId {
  if (sectionVocabularies.length === 0) return DEFAULT_VOCABULARY
  return sharedVocabulary(sectionVocabularies) ?? NEUTRAL_VOCABULARY
}

/**
 * A person's vocabulary for one role (REQ-SV04): the vocabulary of the sections in which the person holds the role
 * when they share one, else the club's.
 */
export function personVocabulary(sectionVocabularies: readonly VocabularyId[], club: VocabularyId): VocabularyId {
  return sharedVocabulary(sectionVocabularies) ?? club
}

/** The variant key of `baseKey` in `vocabulary` when `has` knows it, else the base key (the server's key picker). */
export function pickVocabularyKey(has: (key: string) => boolean, baseKey: string, vocabulary: VocabularyId): string {
  const key = vocabularyKey(baseKey, vocabulary)
  return key !== baseKey && has(key) ? key : baseKey
}

export type VocabularyTranslateParams = Record<string, string | number>

/** The shape of the platform translator (`TranslateFn`, `TranslateWithFallbackFn`): key, fallback or params, params. */
export type VocabularyTranslate = (
  key: string,
  fallbackOrParams?: string | VocabularyTranslateParams,
  params?: VocabularyTranslateParams,
) => string

/**
 * `t` reading the variants of `vocabulary` (REQ-SV05; #1680, moved here for the server in #1683); for `sport` (or no
 * vocabulary) `t` itself, the base texts. The platform translator answers `dict[key] ?? fallback ?? key`, so the
 * variant is asked for WITHOUT the call site's fallback string: with it, a missing variant would answer the fallback
 * instead of the base text. Used by pages (`@vereino/ui`), e-mails and push messages.
 */
export function vocabularyT<T extends VocabularyTranslate>(t: T, vocabulary: VocabularyId | null | undefined): T {
  if (!vocabulary || vocabulary === DEFAULT_VOCABULARY) return t
  const translate: VocabularyTranslate = (key, fallbackOrParams, params) => {
    const variant = vocabularyKey(key, vocabulary)
    const variantParams = typeof fallbackOrParams === 'string' ? params : fallbackOrParams
    const text = variantParams ? t(variant, variantParams) : t(variant)
    return text !== variant ? text : t(key, fallbackOrParams, params)
  }
  return translate as T
}

/** The shape of the server's fallback translator (`TranslateWithFallbackFn`): key, fallback, params. */
export type VocabularyFallbackTranslate = (key: string, fallback?: string, params?: VocabularyTranslateParams) => string

/**
 * `vocabularyT` for the server's fallback translator (`renderLocalized`, e-mails and push; #1683): the variant asked for
 * without a fallback answers the key itself when the catalogue lacks it, and then the base key with the call site's
 * fallback answers.
 */
export function vocabularyFallbackT<T extends VocabularyFallbackTranslate>(
  t: T,
  vocabulary: VocabularyId | null | undefined,
): T {
  if (!vocabulary || vocabulary === DEFAULT_VOCABULARY) return t
  const translate: VocabularyFallbackTranslate = (key, fallback, params) => {
    const variant = vocabularyKey(key, vocabulary)
    const text = t(variant, undefined, params)
    return text !== variant ? text : t(key, fallback, params)
  }
  return translate as T
}
