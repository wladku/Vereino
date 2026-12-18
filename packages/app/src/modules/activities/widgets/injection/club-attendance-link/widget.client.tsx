'use client'
// "Attendance" on Today's "Shortcuts" (E51, D-068; spec J-ST03, REQ-ST05; phase 2, #1706): a row (`<li>`) of the spot
// `vereino:club:today:more` linking to `/club/attendance`. It makes no read of its own besides the feature check
// (`activities.reports.view` or `.view_own`), so nothing it does can be refused (lesson
// `club-spot-widgets-hide-themselves-when-refused`); without either feature it renders nothing.
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { grantsFeature } from '@vereino/ui'
import { ATTENDANCE_GROUPS_HREF } from '../../../components/club/attendance-stats-client'

const REPORT_FEATURES = ['activities.reports.view', 'activities.reports.view_own'] as const

/** A row of Today's "Shortcuts" list (E20-S14 #493): a line under it, the link at least 44 px tall. */
const ROW_CLASS = 'border-b last:border-b-0'
const LINK_CLASS =
  'hover:bg-accent focus-visible:focus-indicator flex min-h-11 flex-col gap-1 rounded-md px-2 py-3 outline-none'

export default function ClubAttendanceLinkWidget() {
  const t = useT()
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
      return REPORT_FEATURES.some((feature) => grantsFeature(granted, feature))
    },
  })
  if (query.data !== true) return null
  return (
    <li className={ROW_CLASS}>
      <Link href={ATTENDANCE_GROUPS_HREF} className={LINK_CLASS} data-testid="club-tile-attendance-stats">
        <span className="font-semibold">{t('activities.attendanceStats.link.title')}</span>
        <span className="text-muted-foreground max-w-prose text-sm">
          {t('activities.attendanceStats.link.description')}
        </span>
      </Link>
    </li>
  )
}
