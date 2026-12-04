import { Page, PageBody } from '@open-mercato/ui/backend/Page'
import { StripeKeysForm } from '../../../components/StripeKeysForm'

export default function OnlinePaymentPage() {
  return (
    <Page>
      <PageBody>
        <StripeKeysForm />
      </PageBody>
    </Page>
  )
}
