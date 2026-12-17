import { ExercisesPage } from '../../../../../components/club/ExercisesPage'

export default function TrainingExerciseRoute({ params }: { params?: { id?: string } }) {
  const id = params?.id
  if (!id) return null
  return <ExercisesPage id={id} />
}
