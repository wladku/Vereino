'use client'
// The ward page's "Absences" section (absence notices spec *UI* row `/club/wards/[personId]`; #1420) on `people`'s
// spot `vereino:club:ward:groups`: only in the page's `section` layout, not in the profile's compact ward card.
import type { InjectionWidgetComponentProps } from '@open-mercato/shared/modules/widgets/injection'
import { AbsenceNoticesSection } from '../../../components/club/AbsenceNoticesSection'

export type ClubWardAbsencesContext = { personId?: string; variant?: 'compact' | 'section' }

export default function ClubWardAbsencesWidget({
  context,
}: InjectionWidgetComponentProps<ClubWardAbsencesContext, Record<string, unknown>>) {
  if (context.variant !== 'section' || !context.personId) return null
  return <AbsenceNoticesSection personId={context.personId} testId="club-ward-absences" />
}
