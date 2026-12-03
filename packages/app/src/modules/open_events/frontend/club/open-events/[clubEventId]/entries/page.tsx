import { EntriesListPage } from '../../../../../components/club/EntriesListPage'

export default function OpenEventEntriesRoute({ params }: { params?: { clubEventId?: string } }) {
  const clubEventId = params?.clubEventId
  if (!clubEventId) return null
  return <EntriesListPage clubEventId={clubEventId} />
}
