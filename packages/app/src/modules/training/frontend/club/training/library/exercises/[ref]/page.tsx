import { LibraryExercisePage } from '../../../../../../components/club/LibraryExercisePage'

export default function TrainingLibraryExerciseRoute({ params }: { params?: { ref?: string } }) {
  const ref = params?.ref
  if (!ref) return null
  return <LibraryExercisePage exerciseRef={ref} />
}
