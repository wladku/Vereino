'use client'
// The "Lifts" section on `activities`' session page (spot `vereino:club:occurrence:member-sections`; parent lifts spec
// M-P1, #922). The spot does not enforce the widget's features, so the section itself renders nothing when the lifts
// read answers 401/403/404 (no feature, lifts off, not eligible).
import * as React from 'react'
import type { InjectionWidgetComponentProps } from '@open-mercato/shared/modules/widgets/injection'
import { SessionLifts } from '../../../components/SessionLifts'

export type SessionLiftsContext = { occurrence?: { id: string } }

export default function SessionLiftsWidget({
  context,
}: InjectionWidgetComponentProps<SessionLiftsContext, Record<string, unknown>>) {
  const id = context?.occurrence?.id
  if (!id) return null
  return <SessionLifts occurrenceId={id} />
}
