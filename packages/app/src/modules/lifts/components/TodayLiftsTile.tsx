'use client'
// The "Lifts" tile of `/club` — Today (parent lifts spec M-P4, REQ-LF09; #922): the next agreed lift (session,
// direction, time, driver) and "Decisions waiting: N", linking to the session. Renders nothing while lifts are off,
// without the consent, or when nothing is upcoming; a loading skeleton; an error hides the tile.
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { MemberSkeleton, StatusTag } from '@vereino/ui'
import { MY_LIFTS_QUERY_KEY, fetchMyLifts, sessionHref } from './lifts-client'

const TILE_CLASS = 'bg-card flex h-full flex-col gap-3 rounded-lg border p-4'

export function TodayLiftsTile() {
  const t = useT()
  const locale = useLocale()
  const query = useQuery({ queryKey: [MY_LIFTS_QUERY_KEY, 'today'], queryFn: () => fetchMyLifts(true), retry: false })
  if (query.isLoading) return <MemberSkeleton shape="rows" label={t('lifts.today.loading')} />
  const load = query.data
  if (query.isError || !load || load.status === 'hidden') return null
  const next = load.data.items[0]
  const waiting = load.data.decisionsWaiting
  if (!next && waiting === 0) return null
  return (
    <section aria-labelledby="club-today-lifts" className={TILE_CLASS} data-testid="club-today-lifts-tile">
      <h2 id="club-today-lifts" className="font-semibold">
        {t('lifts.today.title')}
      </h2>
      {next ? (
        <Link
          href={sessionHref(next.session.id)}
          className="focus-visible:ring-ring flex min-h-11 flex-col gap-1 rounded-md focus-visible:ring-2 focus-visible:outline-none"
          data-testid="club-today-lifts-next"
        >
          <span className="text-sm font-medium">
            {next.session.activityName ?? t('lifts.email.session')} ·{' '}
            {new Intl.DateTimeFormat(locale, {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            }).format(new Date(next.session.startAt))}
          </span>
          <span className="text-muted-foreground text-sm">
            {t(`lifts.direction.${next.direction}`)} · {next.pickupTime} ·{' '}
            {t('lifts.section.driver', { name: next.driverName })}
          </span>
        </Link>
      ) : null}
      {waiting > 0 ? (
        <StatusTag status="warning">
          <span data-testid="club-today-lifts-decisions" data-count={String(waiting)}>
            {t('lifts.today.decisions', { count: waiting })}
          </span>
        </StatusTag>
      ) : null}
    </section>
  )
}
