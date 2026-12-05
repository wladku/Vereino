'use client'
// The member "Duties" section on `activities`' session page (spot `vereino:club:occurrence:member-sections`; volunteer
// duty spec M-D1, #1126). The spot does not enforce the widget's features, so `SessionDuties` checks `duties.use` and the
// club switch before its first read (lesson `club-spot-widgets-hide-themselves-when-refused`). A staff-only reader (no
// member read of the session) gets the staff section instead.
import * as React from 'react'
import type { InjectionWidgetComponentProps } from '@open-mercato/shared/modules/widgets/injection'
import { SessionDuties } from '../../../components/SessionDuties'

export type SessionDutiesContext = { occurrence?: { id: string }; as?: string | null; staffAs?: string | null }

export default function SessionDutiesWidget({
  context,
}: InjectionWidgetComponentProps<SessionDutiesContext, Record<string, unknown>>) {
  const id = context.occurrence?.id
  if (!id) return null
  if (!context.as && context.staffAs) return null
  return <SessionDuties occurrenceId={id} />
}
