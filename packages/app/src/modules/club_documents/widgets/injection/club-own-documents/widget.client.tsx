'use client'
// The member's own "Documents" on `people`'s spot `vereino:club:profile:sections` (`/club/profile`; participation
// declarations spec REQ-PD08, #1697). A guardian whom no document applies to sees nothing here (their wards' documents
// are on the ward pages).
import * as React from 'react'
import { PersonDocumentsSection } from '../../../components/member/PersonDocumentsSection'
import { useClubProfile } from '../../../components/member/club-profile'

export default function ClubOwnDocumentsWidget() {
  const query = useClubProfile()
  const profile = query.data?.status === 'ok' ? query.data.profile : null
  if (!profile) return null
  return <PersonDocumentsSection personId={profile.person.id} timeZone={profile.club.timezone} hideWhenEmpty />
}
