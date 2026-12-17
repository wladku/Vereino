import { ClubDocumentPage } from '../../../../components/member/ClubDocumentPage'

export default function ClubDocumentRoute({ params }: { params?: { id?: string } }) {
  const id = params?.id
  if (!id) return null
  return <ClubDocumentPage id={id} />
}
