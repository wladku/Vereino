'use client'
// The staff "Duties" section on `activities`' session page (spot `vereino:club:occurrence:sections`, rendered for the
// session's staff; volunteer duty spec S-D1, #1126). The spot does not enforce the widget's features, so
// `SessionDutiesStaff` checks `duties.manage` and the club switch before its first read (lesson
// `club-spot-widgets-hide-themselves-when-refused`).
import * as React from 'react'
import type { InjectionWidgetComponentProps } from '@open-mercato/shared/modules/widgets/injection'
import { SessionDutiesStaff } from '../../../components/SessionDutiesStaff'

export type SessionDutiesStaffContext = { occurrence?: { id: string } }

export default function SessionDutiesStaffWidget({
  context,
}: InjectionWidgetComponentProps<SessionDutiesStaffContext, Record<string, unknown>>) {
  const id = context.occurrence?.id
  if (!id) return null
  return <SessionDutiesStaff occurrenceId={id} />
}
