'use client'
// The "Duties: N free places" badge of a staff session card on the club calendar (spot
// `vereino:club:sessions:row-badges`; volunteer duty spec REQ-VD13; phase 3, #1128). Every card of a list reads the same
// batch (`occurrenceIds` of the spot context, one query key) after the feature check and the club switch (no call a
// caller without `duties.manage`, or a club with duties off, would refuse). Hidden at 0 free places and when a read
// fails.
import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import type { InjectionWidgetComponentProps } from '@open-mercato/shared/modules/widgets/injection'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { FEATURE_CHECK_RETRIES, StatusTag } from '@vereino/ui'
import {
  DUTIES_COUNTS_QUERY_KEY,
  DUTIES_FEATURE_QUERY_KEY,
  DUTIES_MANAGE_FEATURE,
  DUTIES_STATUS_QUERY_KEY,
  dutiesEnabled,
  fetchFreePlaceCounts,
  holdsFeature,
} from '../../../components/duties-client'

export type DutiesRowBadgeContext = { occurrenceId?: string; occurrenceIds?: string[] }

function RowBadge({ occurrenceId, occurrenceIds }: { occurrenceId: string; occurrenceIds: readonly string[] }) {
  const t = useT()
  const feature = useQuery({
    queryKey: [DUTIES_FEATURE_QUERY_KEY, DUTIES_MANAGE_FEATURE],
    queryFn: () => holdsFeature(DUTIES_MANAGE_FEATURE),
    retry: FEATURE_CHECK_RETRIES,
  })
  const enabled = useQuery({
    queryKey: [DUTIES_STATUS_QUERY_KEY],
    queryFn: dutiesEnabled,
    enabled: feature.data === true,
    retry: false,
  })
  const counts = useQuery({
    queryKey: [DUTIES_COUNTS_QUERY_KEY, occurrenceIds.join(',')],
    queryFn: () => fetchFreePlaceCounts(occurrenceIds),
    enabled: feature.data === true && enabled.data === true,
    retry: false,
  })
  const free = counts.data?.find((row) => row.occurrenceId === occurrenceId)?.freePlaces ?? 0
  if (free === 0) return null
  return (
    <span data-testid="duties-row-badge" data-occurrence-id={occurrenceId}>
      <StatusTag status="warning">{t('duties.badge.free', { count: free })}</StatusTag>
    </span>
  )
}

export default function DutiesRowBadgeWidget({
  context,
}: InjectionWidgetComponentProps<DutiesRowBadgeContext, Record<string, unknown>>) {
  const id = context.occurrenceId
  const ids = context.occurrenceIds ?? []
  if (!id || !ids.includes(id)) return null
  return <RowBadge occurrenceId={id} occurrenceIds={ids.slice(0, 100)} />
}
