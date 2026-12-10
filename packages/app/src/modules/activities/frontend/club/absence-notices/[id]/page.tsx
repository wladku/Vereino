import { AbsenceNoticeFormPage } from '../../../../components/club/AbsenceNoticeFormPage'

export default function ClubAbsenceNoticeRoute({ params }: { params?: { id?: string } }) {
  const id = params?.id
  if (!id) return null
  return <AbsenceNoticeFormPage id={id} />
}
