import { OutlinePrintPage } from '../../../../../../components/club/OutlinePrintPage'
import { printLabels } from '../../../../../../components/club/print-labels'

export default async function TrainingOutlinePrintRoute({ params }: { params?: { id?: string } }) {
  const id = params?.id
  if (!id) return null
  return <OutlinePrintPage id={id} labels={await printLabels()} />
}
