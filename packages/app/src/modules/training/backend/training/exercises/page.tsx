import { Page, PageBody } from '@open-mercato/ui/backend/Page'
import { ExercisesTable } from '../../../components/backend/ExercisesTable'

export default function TrainingExercisesBackendPage() {
  return (
    <Page>
      <PageBody>
        <ExercisesTable />
      </PageBody>
    </Page>
  )
}
