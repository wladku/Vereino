import { ConfirmationPrintPage } from '../../../../../../components/print/ConfirmationPrintPage'

export default function ClubConfirmationPrintRoute({ params }: { params?: { id?: string } }) {
  const id = params?.id
  if (!id) return null
  return <ConfirmationPrintPage id={id} />
}
