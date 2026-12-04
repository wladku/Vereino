import { EntryPage } from '../../../../../components/club/EntryPage'

export default function OpenEventEntryRoute({ params }: { params?: { id?: string } }) {
  const id = params?.id
  if (!id) return null
  return <EntryPage id={id} />
}
