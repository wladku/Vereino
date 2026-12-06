import { CheckInPage } from '../../../../../components/club/CheckInPage'

export default function OpenEventCheckInRoute({ params }: { params?: { clubEventId?: string } }) {
  const clubEventId = params?.clubEventId
  if (!clubEventId) return null
  return <CheckInPage clubEventId={clubEventId} />
}
