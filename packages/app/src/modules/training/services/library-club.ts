// The club side of the library's erasures (training outlines spec *Events* → name consent withdrawn, anonymisation,
// club offboarding; REQ-O14, REQ-O16; E24-S05, #685): which library entries a club's outlines (and, since #1690, which
// shared exercises its exercises) are published as, and the library terms a publisher accepts. Kept out
// of the command files so the departure and club-deletion contributors that `di.ts` registers can use it.
import type { EntityManager } from '@mikro-orm/postgresql'
import { libraryErrorsFor } from '../api/errors'
import { Exercise, Outline, OutlineAuthor } from '../data/entities'
import { LIBRARY_TERMS_VERSION } from '../lib/library'
import type { LibrarySubject } from '../lib/library-shared-exercises'
import type { TrainingScope } from './directory'
import type { TrainingLibrary } from './library'

/**
 * The library terms of the current version for a publisher (training outlines spec *Public content*; exercise library
 * DD-EX11, Q-EX08: one text for outlines and exercises): accepted already, or accepted now with `acceptTerms`, else
 * 409 `library_terms_required`, worded for the `subject` being published (#1743).
 */
export async function ensureLibraryTerms(
  em: EntityManager,
  club: TrainingScope,
  personId: string,
  acceptTerms: boolean | undefined,
  subject: LibrarySubject,
): Promise<void> {
  const accepted = await em.count(OutlineAuthor, {
    ...club,
    personId,
    termsVersion: LIBRARY_TERMS_VERSION,
    deletedAt: null,
  })
  if (accepted > 0) return
  if (acceptTerms !== true) return libraryErrorsFor(subject).throw('library_terms_required')
  em.persist(
    em.create(OutlineAuthor, { ...club, personId, termsVersion: LIBRARY_TERMS_VERSION, acceptedAt: new Date() }),
  )
  await em.flush()
}

/**
 * Strips the person's name from the entries of the outlines they wrote (live or deleted) and from their copies, and
 * from the shared exercises published from the exercises they wrote (exercise library phase 3, #1690).
 */
export async function stripAuthorIn(
  library: TrainingLibrary,
  em: EntityManager,
  club: TrainingScope,
  personId: string,
): Promise<number> {
  const outlines = await em.find(
    Outline,
    { ...club, authorPersonId: personId, publishedEntryId: { $ne: null } },
    { fields: ['id', 'publishedEntryId'] },
  )
  const entryIds = outlines.flatMap((row) => (row.publishedEntryId ? [row.publishedEntryId] : []))
  const exercises = await em.find(
    Exercise,
    { ...club, authorPersonId: personId, publishedExerciseId: { $ne: null } },
    { fields: ['id'] },
  )
  return (
    (await library.stripAuthorName(em, entryIds)) +
    (await library.stripExerciseAuthorName(
      em,
      club,
      exercises.map((row) => row.id),
    ))
  )
}
