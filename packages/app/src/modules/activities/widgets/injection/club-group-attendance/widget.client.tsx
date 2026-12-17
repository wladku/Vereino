'use client'
// "Attendance" on `groups`' page `/club/groups/[id]` (E51, D-068; spec J-ST01, phase 1, #1687): the link to the group's
// attendance statistics. It makes no read of its own besides the feature check (`activities.reports.view` or
// `.view_own`), so nothing it does can be refused (lesson `club-spot-widgets-hide-themselves-when-refused`); the page
// it opens answers a group outside the caller's reach with its not-found state.
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import type { InjectionWidgetComponentProps } from '@open-mercato/shared/modules/widgets/injection'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { groupAttendanceStatsHref } from '../../../components/club/attendance-stats-client'

export type ClubGroupAttendanceContext = { groupId?: unknown }

const REPORT_FEATURES = ['activities.reports.view', 'activities.reports.view_own'] as const

function useMayReadStats(): boolean {
  const query = useQuery({
    queryKey: ['feature-check', ...REPORT_FEATURES],
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const call = await apiCall<{ granted?: unknown[] }>('/api/auth/feature-check', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ features: [...REPORT_FEATURES] }),
      })
      const granted = call.ok && Array.isArray(call.result?.granted) ? call.result.granted.map(String) : []
      return granted.some(
        (entry) => entry === '*' || entry === 'activities.*' || (REPORT_FEATURES as readonly string[]).includes(entry),
      )
    },
  })
  return query.data === true
}

export default function ClubGroupAttendanceWidget({
  context,
}: InjectionWidgetComponentProps<ClubGroupAttendanceContext, Record<string, unknown>>) {
  const t = useT()
  const groupId = typeof context.groupId === 'string' && context.groupId ? context.groupId : null
  const mayRead = useMayReadStats()
  if (!groupId || !mayRead) return null
  return (
    <Link
      href={groupAttendanceStatsHref(groupId)}
      className="text-primary inline-flex min-h-11 items-center self-start text-sm underline"
      data-testid="club-group-attendance"
    >
      {t('activities.attendanceStats.groupLink')}
    </Link>
  )
}
