import { Page, PageBody } from '@open-mercato/ui/backend/Page'
import { DocumentEditForm } from '../../../../components/panel/DocumentForm'

export default function ClubDocumentsEditPage({ params }: { params?: { id?: string } }) {
  const id = params?.id
  if (!id) return null
  return (
    <Page>
      <PageBody>
        <DocumentEditForm id={id} />
      </PageBody>
    </Page>
  )
}
