'use client'
// The coach's Start card (E51, D-068; spec J-ST02, REQ-ST04; phase 2, #1706): "Attendance in my groups" — this month
// and the season across the groups the person coaches, and the trainings not settled yet, which open the unsettled
// sheet. It sits inside Today's Attendance tile (the widget `activities.injection.club-today` on
// `vereino:club:today:sections`), so Today keeps at most three tiles (R01.5, ISSUE-493). Before its read it checks
// `activities.reports.view_own` (lesson `club-spot-widgets-hide-themselves-when-refused`); it hides without the feature,
// for a person who coaches no group, and on a refused read (its 403 never reaches react-query: lesson
// `query-error-with-403-status-raises-platform-toast`). Numbers change at the next read after a list is closed (no cache).
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { Button } from '@open-mercato/ui/primitives/button'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { grantsFeature } from '@vereino/ui'
import type { AttendanceOverview } from '../../services/attendance-stats'
import { OWN_FORBIDDEN_STATE } from '../client-helpers'
import { ATTENDANCE_GROUPS_HREF } from './attendance-stats-client'
import { Rate, type Translate } from './AttendanceRate'
import { UnsettledSessionsSheet } from './UnsettledSessionsSheet'

const VIEW_OWN_FEATURE = 'activities.reports.view_own'

export const ATTENDANCE_OVERVIEW_QUERY_KEY = ['activities-attendance-stats-overview'] as const

class OverviewLoadError extends Error {
  constructor(readonly httpStatus: number) {
    super(String(httpStatus))
  }
}

function useOverview() {
  return useQuery({
    queryKey: ATTENDANCE_OVERVIEW_QUERY_KEY,
    retry: false,
    queryFn: async (): Promise<AttendanceOverview | null> => {
      const check = await apiCall<{ granted?: unknown[] }>('/api/auth/feature-check', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ features: [VIEW_OWN_FEATURE] }),
      })
      const granted = check.ok && Array.isArray(check.result?.granted) ? check.result.granted.map(String) : []
      if (!grantsFeature(granted, VIEW_OWN_FEATURE)) return null
      const call = await apiCall<AttendanceOverview>('/api/activities/attendance-stats/overview', OWN_FORBIDDEN_STATE)
      if (call.status === 401 || call.status === 403) return null
      if (!call.ok || !call.result) throw new OverviewLoadError(call.status)
      return call.result
    },
  })
}

export function AttendanceStatsTodayPart() {
  const t = useT() as Translate
  const query = useOverview()
  const [sheetOpen, setSheetOpen] = React.useState(false)
  if (query.isPending) return null
  if (query.isError) {
    return (
      <div className="flex flex-col items-start gap-2" data-testid="club-today-attendance-stats" role="alert">
        <p className="text-muted-foreground text-sm">{t('activities.attendanceStats.errors.load')}</p>
        <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => void query.refetch()}>
          {t('activities.club.actions.retry')}
        </Button>
      </div>
    )
  }
  const overview = query.data
  if (!overview || overview.groups === 0) return null
  return (
    <div className="flex flex-col gap-2" data-testid="club-today-attendance-stats">
      <h3 className="refresh:font-heading refresh:text-base refresh:font-extrabold text-sm font-semibold">
        {t('activities.attendanceStats.today.title')}
      </h3>
      <dl className="grid grid-cols-2 gap-2">
        <div className="refresh:rounded-card refresh:border refresh:p-3 flex flex-col gap-0.5">
          <dt className="text-muted-foreground text-xs">{t('activities.attendanceStats.periods.thisMonth')}</dt>
          <dd>
            <Rate block={overview.thisMonth} t={t} testId="club-today-attendance-stats-month" />
          </dd>
        </div>
        <div className="refresh:rounded-card refresh:border refresh:p-3 flex flex-col gap-0.5">
          <dt className="text-muted-foreground text-xs">{t('activities.attendanceStats.periods.season')}</dt>
          <dd>
            <Rate block={overview.season} t={t} testId="club-today-attendance-stats-season" />
          </dd>
        </div>
      </dl>
      <div className="flex flex-wrap items-center gap-2">
        {overview.unsettled.total > 0 ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11"
            aria-haspopup="dialog"
            data-testid="club-today-attendance-stats-unsettled"
            onClick={() => {
              setSheetOpen(true)
            }}
          >
            {t('activities.attendanceStats.today.unsettled', { count: overview.unsettled.total })}
          </Button>
        ) : null}
        <Link
          href={ATTENDANCE_GROUPS_HREF}
          className="text-primary inline-flex min-h-11 items-center text-sm underline"
          data-testid="club-today-attendance-stats-groups"
        >
          {t('activities.attendanceStats.today.allGroups')}
        </Link>
      </div>
      <UnsettledSessionsSheet open={sheetOpen} onOpenChange={setSheetOpen} unsettled={overview.unsettled} />
    </div>
  )
}
