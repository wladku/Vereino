import { CoverRequestPage } from '../../../../components/club/CoverRequestPage'

export default function ClubCoverRequestRoute({ params }: { params?: { id?: string } }) {
  const id = params?.id
  if (!id) return null
  return <CoverRequestPage id={id} />
}
