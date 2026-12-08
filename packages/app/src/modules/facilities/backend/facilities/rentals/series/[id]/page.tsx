import { Page, PageBody } from '@open-mercato/ui/backend/Page'
import { RentalSeriesRecord } from '../../../../../components/RentalSeriesRecord'

export default function FacilitiesRentalSeriesPage({ params }: { params?: { id?: string } }) {
  const id = params?.id
  if (!id) return null
  return (
    <Page>
      <PageBody>
        <RentalSeriesRecord id={id} />
      </PageBody>
    </Page>
  )
}
