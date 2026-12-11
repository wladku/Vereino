import { Page, PageBody } from '@open-mercato/ui/backend/Page'
import { UsageDetailView } from '../../../../components/UsageDetailView'

export default function OperatorUsageDetailPage({ params }: { params?: { pilotId?: string } }) {
  return (
    <Page>
      <PageBody>
        <UsageDetailView pilotId={params?.pilotId ?? ''} />
      </PageBody>
    </Page>
  )
}
