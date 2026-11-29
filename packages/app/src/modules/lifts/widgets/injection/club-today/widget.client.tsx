'use client'
// The lifts tile on `people`'s Today page (spot `vereino:club:today:sections`; parent lifts spec M-P4, #922). The spot
// context carries the member profile; while the club has lifts off the tile renders nothing and makes no call (the
// route answers 404 then, and Today stays free of refusals, #483).
import * as React from 'react'
import type { InjectionWidgetComponentProps } from '@open-mercato/shared/modules/widgets/injection'
import { TodayLiftsTile } from '../../../components/TodayLiftsTile'

export type ClubTodayLiftsContext = { profile?: { club?: { liftsEnabled?: boolean } } }

export default function ClubTodayLiftsWidget({
  context,
}: InjectionWidgetComponentProps<ClubTodayLiftsContext, Record<string, unknown>>) {
  if (context?.profile?.club?.liftsEnabled !== true) return null
  return <TodayLiftsTile />
}
