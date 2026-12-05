import { OpenEventSetupPage } from '../../../../../components/club/OpenEventSetupPage'

export default function OpenEventSetupRoute({ params }: { params?: { clubEventId?: string } }) {
  const clubEventId = params?.clubEventId
  if (!clubEventId) return null
  return <OpenEventSetupPage clubEventId={clubEventId} />
}
