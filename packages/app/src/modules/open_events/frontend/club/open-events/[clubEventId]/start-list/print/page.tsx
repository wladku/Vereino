import { StartListPrintPage } from '../../../../../../components/club/StartListPrintPage'

export default function OpenEventStartListPrintRoute({ params }: { params?: { clubEventId?: string } }) {
  const clubEventId = params?.clubEventId
  if (!clubEventId) return null
  return <StartListPrintPage clubEventId={clubEventId} />
}
