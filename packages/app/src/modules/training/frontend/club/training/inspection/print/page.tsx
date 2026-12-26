import { InspectionPrintPage } from '../../../../../components/club/InspectionPrintPage'
import { printLabels } from '../../../../../components/club/print-labels'

export default async function TrainingInspectionPrintRoute() {
  return <InspectionPrintPage labels={await printLabels()} />
}
