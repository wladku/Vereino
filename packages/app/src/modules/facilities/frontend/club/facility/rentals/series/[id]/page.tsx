import { ClubSeriesPage } from '../../../../../../components/club-facility/ClubSeriesPage'

export default function ClubFacilitySeriesRoute({ params }: { params?: { id?: string } }) {
  const id = params?.id
  if (!id) return null
  return <ClubSeriesPage id={id} />
}
