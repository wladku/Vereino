// The words for people in stored notifications (section vocabulary spec REQ-SV08, DD-SV06; phase 3, #1683). A stored
// notification is translated in the browser from its `titleKey` and `bodyKey`, so the producer stores the variant key
// of the section's vocabulary (`<key>__instruction`) when the catalogue has one; a key without variants stays as it is.
// The club title (`…titleWithClub`, DD-GA12) is chosen first, so its variant is `…titleWithClub__instruction`. Web push
// reads the vocabulary back from the stored keys, so a push uses the same words as the notification. Pure.
import {
  DEFAULT_VOCABULARY,
  isVocabularyId,
  parseVocabularyKey,
  pickVocabularyKey,
  type VocabularyId,
} from '@vereino/core'

/** The parts of a notification batch whose keys carry the vocabulary. */
export type VocabularyKeyedNotification = {
  titleKey?: string
  title?: string
  bodyKey?: string
  body?: string
}

function pick(
  key: string | undefined,
  text: string | undefined,
  vocabulary: VocabularyId,
  has: (key: string) => boolean,
): { key?: string; text?: string } {
  if (!key) return { key, text }
  const picked = pickVocabularyKey(has, key, vocabulary)
  // A text equal to the key (the platform builder's fallback) follows the key.
  return { key: picked, text: text === key ? picked : text }
}

/**
 * The batch with the variant keys of `vocabulary` where `has` knows them; without a vocabulary, for `sport`, or when no
 * key changes, the batch itself.
 */
export function withVocabularyKeys<T extends VocabularyKeyedNotification>(
  batch: T,
  vocabulary: VocabularyId | null | undefined,
  has: (key: string) => boolean,
): T {
  if (!vocabulary) return batch
  const title = pick(batch.titleKey, batch.title, vocabulary, has)
  const body = pick(batch.bodyKey, batch.body, vocabulary, has)
  if (title.key === batch.titleKey && body.key === batch.bodyKey) return batch
  return {
    ...batch,
    ...(batch.titleKey === undefined ? {} : { titleKey: title.key }),
    ...(batch.title === undefined ? {} : { title: title.text }),
    ...(batch.bodyKey === undefined ? {} : { bodyKey: body.key }),
    ...(batch.body === undefined ? {} : { body: body.text }),
  }
}

/** A stored key without its vocabulary suffix: what the producer chose before the words were applied. */
export function withoutVocabulary(key: string | null | undefined): string | null | undefined {
  if (!key) return key
  return parseVocabularyKey(key)?.baseKey ?? key
}

/** The vocabulary a stored notification was written in (from its title or body key), or null for today's words. */
export function notificationVocabulary(notification: {
  titleKey?: string | null
  bodyKey?: string | null
}): VocabularyId | null {
  const fromKey = (key: string | null | undefined) => (key ? (parseVocabularyKey(key)?.vocabulary ?? null) : null)
  return fromKey(notification.titleKey) ?? fromKey(notification.bodyKey)
}

/**
 * The key under which a dispatch stores its vocabulary next to the template's params (e-mails, #1683): the params are
 * one encrypted JSON column, and the templates' schemas never see the key (`splitDispatchVocabulary` removes it).
 */
export const DISPATCH_VOCABULARY_KEY = '__vocabulary'

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The params to store: with the vocabulary when it is not today's words and the params are an object. */
export function paramsWithVocabulary(params: unknown, vocabulary: VocabularyId | null | undefined): unknown {
  if (!vocabulary || vocabulary === DEFAULT_VOCABULARY || !isPlainObject(params)) return params
  return { ...params, [DISPATCH_VOCABULARY_KEY]: vocabulary }
}

/** Stored params split into the template's params and the vocabulary (null without one, or for an unknown value). */
export function splitDispatchVocabulary(raw: unknown): { params: unknown; vocabulary: VocabularyId | null } {
  if (!isPlainObject(raw) || !(DISPATCH_VOCABULARY_KEY in raw)) return { params: raw, vocabulary: null }
  const { [DISPATCH_VOCABULARY_KEY]: stored, ...params } = raw
  return { params, vocabulary: isVocabularyId(stored) ? stored : null }
}
