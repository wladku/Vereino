'use client'
// The "Lifts" section on `activities`' session page (spot `vereino:club:occurrence:member-sections`; parent lifts spec
// M-P1, #922). The spot does not enforce the widget's features, so the section itself renders nothing when the lifts
// read answers 401/403/404 (no feature, not eligible). While lifts are off (`liftsEnabled` of the spot context, from the
// member profile) it makes no call at all: the route answers 404 then, and the session page stays free of refusals (#483).
// On a cancelled session (`occurrence.status` of the spot context) it renders nothing either: the page already says the
// session is cancelled, and an invitation to share cars to it would say the opposite (#1909).
import * as React from 'react'
import type { InjectionWidgetComponentProps } from '@open-mercato/shared/modules/widgets/injection'
import { SessionLifts } from '../../../components/SessionLifts'

export type SessionLiftsContext = { occurrence?: { id: string; status?: string }; liftsEnabled?: boolean }

export default function SessionLiftsWidget({
  context,
}: InjectionWidgetComponentProps<SessionLiftsContext, Record<string, unknown>>) {
  const id = context?.occurrence?.id
  if (!id || context?.liftsEnabled !== true || context.occurrence?.status === 'cancelled') return null
  return <SessionLifts occurrenceId={id} />
}
