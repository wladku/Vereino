import { VersionPrintPage } from '../../../../../../components/print/VersionPrintPage'

export default function ClubVersionPrintRoute({ params }: { params?: { id?: string } }) {
  const id = params?.id
  if (!id) return null
  return <VersionPrintPage id={id} />
}
