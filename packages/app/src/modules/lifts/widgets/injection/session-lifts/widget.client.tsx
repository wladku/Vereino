'use client'
// The "Lifts" section on `activities`' session page (spot `vereino:club:occurrence:member-sections`; parent lifts spec
// M-P1, #922). The spot does not enforce the widget's features, so the section itself renders nothing when the lifts
// read answers 401/403/404 (no feature, not eligible). It makes no call while lifts are off (`liftsEnabled` of the spot
// context, from the member profile) or for a reader who is not eligible on the session: only a member read that found
// the session (`memberSession`) or the session's coach (`staffAs: 'coach'`) reads it, so a section coordinator's page
// stays free of refusals (#483, #1908; `sessionLiftsTarget`). On a cancelled session (`occurrence.status` of the spot
// context) it renders nothing either: the page already says the session is cancelled, and an invitation to share cars
// to it would say the opposite (#1909).
import * as React from 'react'
import type { InjectionWidgetComponentProps } from '@open-mercato/shared/modules/widgets/injection'
import { SessionLifts } from '../../../components/SessionLifts'
import { sessionLiftsTarget, type SessionLiftsSpotContext } from '../../../lib/session-section'

export type SessionLiftsContext = SessionLiftsSpotContext

export default function SessionLiftsWidget({
  context,
}: InjectionWidgetComponentProps<SessionLiftsContext, Record<string, unknown>>) {
  const id = sessionLiftsTarget(context)
  if (!id) return null
  return <SessionLifts occurrenceId={id} />
}
