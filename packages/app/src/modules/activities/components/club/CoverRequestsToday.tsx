'use client'
// The cover requests on Today's Attendance tile (coach substitutions spec UI row "Today tile", J-CS01 steps 3–4;
// #1581): "Cover requests for you" — the open requests offered to the coach, the ones they accepted and their own — and
// "Waiting for your confirmation" for a coordinator or an administrator. Each row opens the request's page. Renders
// nothing while nothing waits.
import * as React from 'react'
import Link from 'next/link'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { formatClockTime, formatDayHeading } from '@vereino/ui'
import { coverRequestHref, type CoverRequestView } from './cover-client'

const LINK_CLASS =
  'hover:bg-accent focus-visible:focus-indicator flex min-h-11 flex-col rounded-md px-2 py-1 outline-none'

function CoverRow({ request, timeZone, line }: { request: CoverRequestView; timeZone: string; line: string }) {
  const locale = useLocale()
  const t = useT()
  const start = new Date(request.occurrence.startAt)
  return (
    <li data-testid="club-today-cover" data-role={request.role} data-status={request.status} data-id={request.id}>
      <Link href={coverRequestHref(request.id)} className={LINK_CLASS}>
        <span className="text-sm font-semibold">{line}</span>
        <span className="text-muted-foreground text-xs">
          {[
            request.occurrence.activityName ?? t('activities.club.session.untitled'),
            `${formatDayHeading(request.occurrence.occurrenceDate, locale)} ${formatClockTime(start, locale, timeZone)}`,
            request.occurrence.groupName,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </Link>
    </li>
  )
}

export function CoverRequestsToday({
  mine,
  toConfirm,
  timeZone,
}: {
  mine: readonly CoverRequestView[]
  toConfirm: readonly CoverRequestView[]
  timeZone: string
}) {
  const t = useT()
  const line = (request: CoverRequestView): string => {
    if (request.role === 'candidate') return t('activities.cover.today.offer', { name: request.requestedByName ?? '' })
    if (request.role === 'acceptor') return t('activities.cover.today.accepted')
    if (request.role === 'confirmer') {
      return t('activities.cover.today.confirm', {
        name: request.acceptedByName ?? '',
        coach: request.requestedByName ?? '',
      })
    }
    return request.status === 'accepted'
      ? t('activities.cover.state.accepted', { name: request.acceptedByName ?? '' })
      : t('activities.cover.state.open')
  }
  return (
    <>
      {mine.length > 0 ? (
        <div className="flex flex-col gap-2" data-testid="club-tile-cover-mine">
          <h3 className="text-sm font-semibold">{t('activities.cover.today.mineTitle')}</h3>
          <ul className="flex flex-col gap-1">
            {mine.map((request) => (
              <CoverRow key={request.id} request={request} timeZone={timeZone} line={line(request)} />
            ))}
          </ul>
        </div>
      ) : null}
      {toConfirm.length > 0 ? (
        <div className="flex flex-col gap-2" data-testid="club-tile-cover-confirm">
          <h3 className="text-sm font-semibold">{t('activities.cover.today.confirmTitle')}</h3>
          <ul className="flex flex-col gap-1">
            {toConfirm.map((request) => (
              <CoverRow key={request.id} request={request} timeZone={timeZone} line={line(request)} />
            ))}
          </ul>
        </div>
      ) : null}
    </>
  )
}
