import { Page, PageBody } from '@open-mercato/ui/backend/Page'
import { BackendEntryPage } from '../../../../components/backend/BackendEntryPage'

export default function OpenEventsBackendEntryPage({ params }: { params?: { id?: string } }) {
  const id = params?.id
  if (!id) return null
  return (
    <Page>
      <PageBody>
        <BackendEntryPage id={id} />
      </PageBody>
    </Page>
  )
}
