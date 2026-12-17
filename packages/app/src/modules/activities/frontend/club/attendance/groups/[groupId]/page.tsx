import { GroupAttendanceStatsPage } from '../../../../../components/club/GroupAttendanceStatsPage'

export default function GroupAttendanceStatsRoute({ params }: { params?: { groupId?: string } }) {
  const groupId = params?.groupId
  if (!groupId) return null
  return <GroupAttendanceStatsPage groupId={groupId} />
}
