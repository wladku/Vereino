'use client'
// The staff-row injection spot of one roster row (#1599), shared by the club group page and the backend Roster tab.
// A participant row or a row without a person renders nothing; a staff row renders the spot, which itself renders
// nothing (no DOM, no request) while no widget is registered for it.
import * as React from 'react'
import { InjectionSpot } from '@open-mercato/ui/backend/injection/InjectionSpot'
import { staffRowSpotContext } from '../lib/staff-row-spots'

export function StaffRowSpot({
  spotId,
  groupId,
  row,
}: {
  spotId: string
  groupId: string
  row: { personId: string | null; role: string | null }
}) {
  const { personId, role } = row
  const context = React.useMemo(() => staffRowSpotContext(groupId, { personId, role }), [groupId, personId, role])
  if (!context) return null
  return <InjectionSpot spotId={spotId} context={context} />
}
