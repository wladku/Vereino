'use client'
// The "Transport" section on `activities`' session page for its staff (spot `vereino:club:occurrence:sections`;
// parent lifts spec M-P5, #923). The spot renders for a coach or coordinator reader but does not enforce the widget's
// features: while lifts are off (`liftsEnabled` of the spot context, from the member profile) the section makes no
// call, and `SessionTransport` runs the feature check before its read (lesson
// `club-spot-widgets-hide-themselves-when-refused`).
import * as React from 'react'
import type { InjectionWidgetComponentProps } from '@open-mercato/shared/modules/widgets/injection'
import { SessionTransport } from '../../../components/SessionTransport'

export type SessionTransportContext = { occurrence?: { id: string }; liftsEnabled?: boolean }

export default function SessionTransportWidget({
  context,
}: InjectionWidgetComponentProps<SessionTransportContext, Record<string, unknown>>) {
  const id = context.occurrence?.id
  if (!id || context.liftsEnabled !== true) return null
  return <SessionTransport occurrenceId={id} />
}
