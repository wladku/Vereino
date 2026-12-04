import { Page, PageBody } from '@open-mercato/ui/backend/Page'
import { EntriesTable } from '../../../components/backend/EntriesTable'

export default function OpenEventsBackendEntriesPage() {
  return (
    <Page>
      <PageBody>
        <EntriesTable />
      </PageBody>
    </Page>
  )
}
