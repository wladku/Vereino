'use client'
// The "Duties" tile of `/club` — Today (volunteer duty spec M-D3, REQ-VD10, J-VD03; phase 2, #1127): the caller's next
// duty (name, session, day and time, linking to the session) and "Looking for volunteers: N", linking to `/club/duties`.
// The tile checks `duties.use` and the club switch before its first duties read (the spot mounts it whatever its
// features; lesson `club-spot-widgets-hide-themselves-when-refused`), so Today raises no refused call (#483). Renders
// nothing while duties are off or nothing is to show; a loading skeleton; an error hides the tile.
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { calendarDateInZone } from '@vereino/core'
import { FEATURE_CHECK_RETRIES, MemberSkeleton, StatusTag, formatDayHeading, formatTimeRange } from '@vereino/ui'
import {
  DUTIES_FEATURE_QUERY_KEY,
  DUTIES_HREF,
  DUTIES_MY_SUMMARY_QUERY_KEY,
  DUTIES_STATUS_QUERY_KEY,
  DUTIES_USE_FEATURE,
  dutiesEnabled,
  fetchMyDutiesSummary,
  holdsFeature,
  sessionDutiesHref,
} from './duties-client'

const TILE_CLASS = 'bg-card flex h-full flex-col gap-3 rounded-lg border p-4'

export function TodayDutiesTile({ timeZone }: { timeZone: string | null }) {
  const t = useT()
  const locale = useLocale()
  const granted = useQuery({
    queryKey: [DUTIES_FEATURE_QUERY_KEY, DUTIES_USE_FEATURE],
    queryFn: () => holdsFeature(DUTIES_USE_FEATURE),
    retry: FEATURE_CHECK_RETRIES,
  })
  const enabled = useQuery({
    queryKey: [DUTIES_STATUS_QUERY_KEY],
    queryFn: dutiesEnabled,
    enabled: granted.data === true,
    retry: false,
  })
  const summary = useQuery({
    queryKey: [DUTIES_MY_SUMMARY_QUERY_KEY],
    queryFn: fetchMyDutiesSummary,
    enabled: granted.data === true && enabled.data === true,
    retry: false,
  })
  if (granted.data !== true || enabled.data !== true) return null
  if (summary.isLoading) return <MemberSkeleton shape="rows" label={t('duties.today.loading')} />
  const data = summary.data
  if (summary.isError || !data) return null
  const { next, openCount } = data
  if (!next && openCount === 0) return null
  const zone = timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  return (
    <section aria-labelledby="club-today-duties" className={TILE_CLASS} data-testid="club-today-duties-tile">
      <h2 id="club-today-duties" className="font-semibold">
        {t('duties.today.title')}
      </h2>
      {next ? (
        <Link
          href={sessionDutiesHref(next.occurrenceId)}
          className="focus-visible:ring-ring flex min-h-11 flex-col gap-1 rounded-md focus-visible:ring-2 focus-visible:outline-none"
          data-testid="club-today-duties-next"
        >
          <span className="text-sm font-medium">{t('duties.today.next', { duty: next.name })}</span>
          <span className="text-muted-foreground text-sm tabular-nums">
            {[next.activityName, formatDayHeading(calendarDateInZone(new Date(next.startsAt), zone), locale)]
              .filter(Boolean)
              .join(' · ')}{' '}
            · {formatTimeRange(new Date(next.startsAt), new Date(next.endsAt), locale, zone)}
          </span>
        </Link>
      ) : null}
      {openCount > 0 ? (
        <Link
          href={DUTIES_HREF}
          className="focus-visible:ring-ring inline-flex min-h-11 items-center self-start rounded-md focus-visible:ring-2 focus-visible:outline-none"
          data-testid="club-today-duties-open"
          data-count={String(openCount)}
        >
          <StatusTag status="success">{t('duties.today.open', { count: openCount })}</StatusTag>
        </Link>
      ) : (
        <Link
          href={DUTIES_HREF}
          className="text-primary inline-flex min-h-11 items-center self-start text-sm underline"
        >
          {t('duties.today.all')}
        </Link>
      )}
    </section>
  )
}
