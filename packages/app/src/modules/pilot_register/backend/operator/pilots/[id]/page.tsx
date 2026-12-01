import { Page, PageBody } from '@open-mercato/ui/backend/Page'
import { PilotDetailView } from '../../../../components/PilotDetailView'

export default function OperatorPilotPage({ params }: { params?: { id?: string } }) {
  return (
    <Page>
      <PageBody>
        <PilotDetailView id={params?.id ?? ''} />
      </PageBody>
    </Page>
  )
}
