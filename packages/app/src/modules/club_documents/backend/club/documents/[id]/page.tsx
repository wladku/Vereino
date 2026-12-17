import { Page, PageBody } from '@open-mercato/ui/backend/Page'
import { DocumentEditForm } from '../../../../components/panel/DocumentForm'

export default function ClubDocumentsEditPage({ params }: { params?: { id?: string } }) {
  const id = params?.id
  if (!id) return null
  return (
    <Page>
      <PageBody>
        {/* A new document (a copy for the next term) starts the editor fresh. */}
        <DocumentEditForm key={id} id={id} />
      </PageBody>
    </Page>
  )
}
