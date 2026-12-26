'use client'
// The "Without a lift: N" badge of a staff session card on the club calendar (spot `vereino:club:sessions:row-badges`;
// parent lifts spec REQ-LF15, #923). Every card of a list reads the same batch (`occurrenceIds` of the spot context, one
// query key), after the feature check (no call a caller without `lifts.transport.view` would be refused) and only while
// lifts are on (`liftsEnabled`, from the member profile). A second badge counts the children who have not answered a
// session that needs a confirmation (#974), so a session nobody confirmed does not read as sorted. Each badge is hidden
// when its count is 0; both when the session is not upcoming or the read fails.
import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import type { InjectionWidgetComponentProps } from '@open-mercato/shared/modules/widgets/injection'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { FEATURE_CHECK_RETRIES, StatusTag } from '@vereino/ui'
import {
  TRANSPORT_COUNTS_QUERY_KEY,
  TRANSPORT_FEATURE_QUERY_KEY,
  canViewTransport,
  fetchTransportCounts,
} from '../../../components/lifts-client'

export type SessionRowBadgeContext = { occurrenceId?: string; occurrenceIds?: string[]; liftsEnabled?: boolean }

function RowBadge({ occurrenceId, occurrenceIds }: { occurrenceId: string; occurrenceIds: readonly string[] }) {
  const t = useT()
  const feature = useQuery({
    queryKey: [TRANSPORT_FEATURE_QUERY_KEY],
    queryFn: canViewTransport,
    retry: FEATURE_CHECK_RETRIES,
  })
  const counts = useQuery({
    queryKey: [TRANSPORT_COUNTS_QUERY_KEY, occurrenceIds.join(',')],
    queryFn: () => fetchTransportCounts(occurrenceIds),
    enabled: feature.data === true,
    retry: false,
  })
  const item = counts.data?.find((row) => row.occurrenceId === occurrenceId)
  const count = item?.withoutLift.children ?? 0
  const unanswered = item?.unanswered ?? 0
  if (count === 0 && unanswered === 0) return null
  return (
    <div className="flex flex-wrap gap-2" data-occurrence-id={occurrenceId}>
      {count > 0 ? (
        <span data-testid="lifts-row-badge">
          <StatusTag status="warning">{t('lifts.transport.badge', { count })}</StatusTag>
        </span>
      ) : null}
      {unanswered > 0 ? (
        <span data-testid="lifts-row-unanswered">
          <StatusTag status="info">{t('lifts.transport.badgeUnanswered', { count: unanswered })}</StatusTag>
        </span>
      ) : null}
    </div>
  )
}

export default function SessionRowBadgeWidget({
  context,
}: InjectionWidgetComponentProps<SessionRowBadgeContext, Record<string, unknown>>) {
  const id = context.occurrenceId
  const ids = context.occurrenceIds ?? []
  if (!id || context.liftsEnabled !== true || !ids.includes(id)) return null
  return <RowBadge occurrenceId={id} occurrenceIds={ids.slice(0, 100)} />
}
