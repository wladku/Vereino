// The `training` error factory, bound to its own error-code table (S4.1, S6.7).
import { errors } from '@/modules/foundation'
import { errorCodes, exerciseErrorCodes } from '../lib/error-codes'
import type { LibrarySubject } from '../lib/library-shared-exercises'

export const trainingErrors = errors(errorCodes)

/** The library codes an exercise shares with an outline, worded for the exercise (#1743). */
export const trainingExerciseErrors = errors(exerciseErrorCodes)

/** The factory whose messages name the library subject at hand: an outline entry or a shared exercise. */
export function libraryErrorsFor(subject: LibrarySubject) {
  return subject === 'exercise' ? trainingExerciseErrors : trainingErrors
}
