'use client'
// The "Open events" tile of `/club` — Today (open tournaments spec M-OE1, REQ-OE07; #1112): "Open events: 5 new
// entries · 2 waiting" as a link to `/club/open-events` (`GET /api/open_events/summary`). Hidden while it loads, for a
// caller without `open_events.entries.manage` (checked first with `POST /api/auth/feature-check`, no summary read: the
// spot does not enforce the widget's `features`, #483) and when no entry is new or waiting; when the counts could not
// be read the tile says so and offers "Try again".
import * as React from 'react'
import Link from 'next/link'
import { Button } from '@open-mercato/ui/primitives/button'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { StatusTag } from '@vereino/ui'
import { useEntrySummary } from '../../../components/club/entries-client'
import { CLUB_OPEN_EVENTS_HREF } from '../../../components/club/open-events-client'

const TILE_CLASS = 'bg-card flex h-full flex-col gap-3 rounded-lg border p-4'
const LINK_CLASS = 'inline-flex min-h-11 min-w-11 items-center underline underline-offset-4'

export default function OpenEventsTodayTileWidget() {
  const t = useT()
  const query = useEntrySummary()
  if (query.data === null) return null
  const summary = query.data ?? null
  const failed = query.isError && !query.isFetching && !summary
  if (!failed && (!summary || (summary.newEntries === 0 && summary.waiting === 0))) return null
  return (
    <section aria-labelledby="club-today-open-events" className={TILE_CLASS} data-testid="open-events-today-tile">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="club-today-open-events" className="font-semibold">
          {t('open_events.today.title')}
        </h2>
        <Link href={CLUB_OPEN_EVENTS_HREF} className={`${LINK_CLASS} text-sm`}>
          {t('open_events.today.open')}
        </Link>
      </div>
      {summary ? (
        <Link
          href={CLUB_OPEN_EVENTS_HREF}
          className="focus-visible:ring-ring inline-flex min-h-11 flex-wrap items-center gap-2 rounded-md focus-visible:ring-2 focus-visible:outline-none"
          data-testid="open-events-today-counts"
          data-new={String(summary.newEntries)}
          data-waiting={String(summary.waiting)}
        >
          <StatusTag status="info">{t('open_events.today.new', { count: summary.newEntries })}</StatusTag>
          {summary.waiting > 0 ? (
            <StatusTag status="warning">{t('open_events.today.waiting', { count: summary.waiting })}</StatusTag>
          ) : null}
        </Link>
      ) : (
        <div className="flex flex-col items-start gap-2" data-testid="open-events-today-error">
          <p className="text-sm">{t('open_events.today.error')}</p>
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('open_events.club.actions.retry')}
          </Button>
        </div>
      )}
    </section>
  )
}
