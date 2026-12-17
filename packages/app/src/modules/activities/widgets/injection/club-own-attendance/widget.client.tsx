'use client'
// The member's own "Attendance" card on `/club/profile` (E51, D-068; spec J-ST04, REQ-ST07; phase 3, #1707) on
// `people`'s spot `vereino:club:profile:sections`: for a member who takes part in a group themself (an adult member, a
// ward with an own account from 16, D-022); hidden without a group in the season.
import { PersonAttendanceCard } from '../../../components/club/PersonAttendanceCard'
import { useClubProfile } from '../../../components/club/club-client'

export default function ClubOwnAttendanceWidget() {
  const query = useClubProfile()
  const profile = query.data?.status === 'ok' ? query.data.profile : null
  if (!profile?.isParticipant) return null
  return <PersonAttendanceCard personId={profile.person.id} testId="club-own-attendance" hideWhenEmpty />
}
