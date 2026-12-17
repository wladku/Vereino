// The words for people of a message (section vocabulary spec REQ-SV08, *Events, Jobs, Notifications*; phase 3,
// #1683). Producers of notifications, e-mails and push messages ask `club_core.vocabulary` (optional DI, read with
// `hasRegistration`: foundation never imports `club_core`) for the vocabulary of the section, the club or a person's
// role they write about, in their own trusted scope. A message never fails because of its wording: without the
// service, or when it fails, the answer is null and the message goes out with today's words.
import type { AwilixContainer } from 'awilix'
import { defaultLocale } from '@open-mercato/shared/lib/i18n/config'
import { loadDictionary } from '@open-mercato/shared/lib/i18n/server'
import { createLogger } from '@open-mercato/shared/lib/logger'
import type { VocabularyId } from '@vereino/core'

/** DI token of `club_core`'s vocabulary service (`club_core/services/vocabulary.ts`). */
export const CLUB_CORE_VOCABULARY_TOKEN = 'club_core.vocabulary'

export type MessageVocabularyScope = { tenantId: string; organizationId: string }

/** Whose words a message uses: one section's, the club's, or a person's in one role. */
export type MessageVocabularySubject =
  { sectionId: string | null } | { club: true } | { personId: string; role: 'coach' | 'participant' }

type VocabularyService = {
  ofSection(scope: MessageVocabularyScope, sectionId: string | null): Promise<VocabularyId>
  ofClub(scope: MessageVocabularyScope): Promise<VocabularyId>
  ofPerson(scope: MessageVocabularyScope, personId: string, role: 'coach' | 'participant'): Promise<VocabularyId>
}

const logger = createLogger('foundation').child({ component: 'message-vocabulary' })

/**
 * The vocabulary of a message about `subject`, read in `scope` (the producer's trusted scope); null (today's words)
 * without `club_core.vocabulary` or when it fails.
 */
export async function messageVocabulary(
  container: AwilixContainer,
  scope: MessageVocabularyScope,
  subject: MessageVocabularySubject,
): Promise<VocabularyId | null> {
  if (!container.hasRegistration(CLUB_CORE_VOCABULARY_TOKEN)) return null
  try {
    const service = container.resolve<VocabularyService>(CLUB_CORE_VOCABULARY_TOKEN)
    if ('sectionId' in subject) return await service.ofSection(scope, subject.sectionId)
    if ('personId' in subject) return await service.ofPerson(scope, subject.personId, subject.role)
    return await service.ofClub(scope)
  } catch (error: unknown) {
    logger.warn('Vocabulary lookup failed; the message uses the base words', {
      code: 'foundation.vocabulary.lookup_failed',
      error: error instanceof Error ? error.name : 'unknown',
    })
    return null
  }
}

/**
 * Whether the catalogues hold `key` (the server's lookup for `pickVocabularyKey`). The default locale is enough:
 * `contracts:check` keeps the key sets of both catalogues identical.
 */
export async function catalogueHas(): Promise<(key: string) => boolean> {
  const dictionary = await loadDictionary(defaultLocale)
  return (key) => Object.prototype.hasOwnProperty.call(dictionary, key)
}
