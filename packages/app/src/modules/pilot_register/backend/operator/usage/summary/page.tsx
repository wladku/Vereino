import { Page, PageBody } from '@open-mercato/ui/backend/Page'
import { UsageSummaryView } from '../../../../components/UsageSummaryView'

export default function OperatorUsageSummaryPage() {
  return (
    <Page>
      <PageBody>
        <UsageSummaryView />
      </PageBody>
    </Page>
  )
}
