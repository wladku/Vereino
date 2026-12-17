'use client'
// The ward page's "Attendance" card (E51, D-068; spec J-ST04, REQ-ST06; phase 3, #1707) on `people`'s spot
// `vereino:club:ward:groups`: only in the page's `section` layout, not in the profile's compact ward card.
import type { InjectionWidgetComponentProps } from '@open-mercato/shared/modules/widgets/injection'
import { PersonAttendanceCard } from '../../../components/club/PersonAttendanceCard'

export type ClubWardAttendanceContext = { personId?: string; variant?: 'compact' | 'section' }

export default function ClubWardAttendanceWidget({
  context,
}: InjectionWidgetComponentProps<ClubWardAttendanceContext, Record<string, unknown>>) {
  if (context.variant !== 'section' || !context.personId) return null
  return <PersonAttendanceCard personId={context.personId} testId="club-ward-attendance" />
}
