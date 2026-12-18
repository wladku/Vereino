import type { Metadata } from 'next'
import { PublicLibraryExercise } from '../../../../components/PublicLibraryExercise'
import { loadPublicExercise } from '../../../../components/public-library-exercise-server'

type Props = { params?: { exerciseId?: string } }

/**
 * `/library/e/[exerciseId]` — a public shared exercise (exercise library spec phase 3, REQ-EX05; #1690). The server
 * reads it through the public API handler, so the HTML holds the exercise without JavaScript; search engines are asked
 * not to index it until the licence and terms are confirmed (Q-O03, ⚠ L-EX1).
 */
export default async function PublicLibraryExerciseRoute({ params }: Props) {
  const exerciseId = params?.exerciseId ?? ''
  return <PublicLibraryExercise exerciseId={exerciseId} initial={await loadPublicExercise(exerciseId)} />
}

PublicLibraryExerciseRoute.generateMetadata = async ({ params }: Props): Promise<Metadata> => {
  const load = await loadPublicExercise(params?.exerciseId ?? '')
  return {
    ...(load?.status === 'ok' ? { title: load.exercise.name } : {}),
    robots: { index: false, follow: false },
  }
}
