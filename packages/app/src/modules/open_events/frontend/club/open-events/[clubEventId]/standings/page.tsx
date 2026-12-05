import { StandingsPage } from '../../../../../components/club/StandingsPage'

export default function OpenEventStandingsRoute({ params }: { params?: { clubEventId?: string } }) {
  const clubEventId = params?.clubEventId
  if (!clubEventId) return null
  return <StandingsPage clubEventId={clubEventId} />
}
