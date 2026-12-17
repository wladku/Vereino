'use client'
// "Documents" of a ward on `people`'s spot `vereino:club:ward:sections` (`/club/wards/[personId]`, context
// `{ personId }`; participation declarations spec REQ-PD08, #1697).
import * as React from 'react'
import type { InjectionWidgetComponentProps } from '@open-mercato/shared/modules/widgets/injection'
import { PersonDocumentsSection } from '../../../components/member/PersonDocumentsSection'
import { useClubProfile } from '../../../components/member/club-profile'

export type ClubWardDocumentsContext = { personId?: string }

export default function ClubWardDocumentsWidget({
  context,
}: InjectionWidgetComponentProps<ClubWardDocumentsContext, Record<string, unknown>>) {
  const query = useClubProfile()
  const profile = query.data?.status === 'ok' ? query.data.profile : null
  const personId = context.personId
  if (!personId || !profile) return null
  return <PersonDocumentsSection personId={personId} timeZone={profile.club.timezone} />
}
