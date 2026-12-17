import { Page, PageBody } from '@open-mercato/ui/backend/Page'
import { DocumentsTable } from '../../../components/panel/DocumentsTable'

export default function ClubDocumentsPage() {
  return (
    <Page>
      <PageBody>
        <DocumentsTable />
      </PageBody>
    </Page>
  )
}
