import { Page, PageBody } from '@open-mercato/ui/backend/Page'
import { BillingListReport } from '../../../../components/BillingListReport'
import { FacilityReportsNav } from '../../../../components/FacilityReportsNav'

export default function FacilitiesBillingListPage() {
  return (
    <Page>
      <PageBody>
        <FacilityReportsNav current="billing">
          <BillingListReport />
        </FacilityReportsNav>
      </PageBody>
    </Page>
  )
}
