'use client'
// The member's own "Absences" section on `/club/profile` (absence notices spec *UI* row `/club/profile`, REQ-AN02;
// #1420) on `people`'s spot `vereino:club:profile:sections`: for a member who takes part in a group themself.
import { AbsenceNoticesSection } from '../../../components/club/AbsenceNoticesSection'
import { useClubProfile } from '../../../components/club/club-client'

export default function ClubOwnAbsencesWidget() {
  const query = useClubProfile()
  const profile = query.data?.status === 'ok' ? query.data.profile : null
  if (!profile?.isParticipant) return null
  return <AbsenceNoticesSection personId={profile.person.id} testId="club-own-absences" />
}
