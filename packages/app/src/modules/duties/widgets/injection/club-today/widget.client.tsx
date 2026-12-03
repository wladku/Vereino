'use client'
// The duties tile on `people`'s Today page (spot `vereino:club:today:sections`; volunteer duty spec M-D3, #1127). The
// spot context carries the member profile (the club's zone); the tile itself checks the feature and the switch before
// its first duties read.
import * as React from 'react'
import type { InjectionWidgetComponentProps } from '@open-mercato/shared/modules/widgets/injection'
import { TodayDutiesTile } from '../../../components/TodayDutiesTile'

export type ClubTodayDutiesContext = { profile?: { club?: { timezone?: string } } }

export default function ClubTodayDutiesWidget({
  context,
}: InjectionWidgetComponentProps<ClubTodayDutiesContext, Record<string, unknown>>) {
  return <TodayDutiesTile timeZone={context?.profile?.club?.timezone ?? null} />
}
