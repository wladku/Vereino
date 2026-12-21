'use client'
// `/club/open-events` — the club events the caller organises (open tournaments spec M-OE1, BR-OE5; #1111): one card per
// event, upcoming first, with its dates in the club's zone, the sign-up status ("Sign-up on", "Sign-up off", "Not set
// up", "Cancelled"), the deadline and the number of categories, and a link to the set-up form ("Set up sign-up" before
// the first save, "Edit sign-up" after). States: loading skeleton, error with retry, empty.
import type * as React from 'react'
import Link from 'next/link'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { MemberSkeleton, StatusTag, browserTimeZone, useClubTimeZone, type StatusTagStatus } from '@vereino/ui'
import { clubEntriesHref } from '../../lib/paths'
import { OpenEventsClubFrame } from './OpenEventsClubFrame'
import {
  eventDatesLabel,
  eventSignupStatus,
  instantDateTimeLabel,
  openEventSetupHref,
  useOpenEvents,
  type EventListItem,
  type EventSignupStatus,
} from './open-events-client'

const STATUS_TAG: Readonly<Record<EventSignupStatus, StatusTagStatus>> = {
  on: 'success',
  off: 'neutral',
  none: 'warning',
  cancelled: 'canceled',
}

function EventCard({ item }: { item: EventListItem }) {
  const t = useT()
  const locale = useLocale()
  const timeZone = useClubTimeZone() ?? browserTimeZone()
  const status = eventSignupStatus(item)
  const dates = eventDatesLabel(item.startsAt, item.endsAt, locale, timeZone)
  const deadline = item.openEvent?.signupClosesAt
    ? instantDateTimeLabel(item.openEvent.signupClosesAt, locale, timeZone)
    : ''
  const headingId = `open-event-${item.clubEventId}`
  return (
    <li
      className="bg-card flex flex-col gap-3 rounded-lg border p-4"
      data-testid="open-event-item"
      data-club-event-id={item.clubEventId}
      aria-labelledby={headingId}
    >
      <div className="flex flex-col gap-1">
        <h2 id={headingId} className="font-semibold break-words">
          {item.name}
        </h2>
        {dates ? <p className="text-muted-foreground text-sm">{dates}</p> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span data-testid="open-event-item-status" data-status={status}>
          <StatusTag status={STATUS_TAG[status]}>{t(`open_events.club.list.status.${status}`)}</StatusTag>
        </span>
        {item.isPublic ? null : (
          <span className="text-muted-foreground text-sm">{t('open_events.club.list.notPublic')}</span>
        )}
      </div>
      {item.openEvent ? (
        <p className="text-muted-foreground text-sm">
          {[
            deadline ? t('open_events.club.list.deadline', { date: deadline }) : t('open_events.club.list.noDeadline'),
            t('open_events.club.list.categories', { count: item.openEvent.categories }),
          ].join(' · ')}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {item.openEvent ? (
          <Button asChild className="min-h-11">
            <Link href={clubEntriesHref(item.clubEventId)} data-testid="open-event-entries-link">
              {t('open_events.club.list.entries')}
            </Link>
          </Button>
        ) : null}
        <Button asChild variant={item.openEvent ? 'outline' : 'default'} className="min-h-11">
          <Link href={openEventSetupHref(item.clubEventId)} data-testid="open-event-setup-link">
            {t(item.openEvent ? 'open_events.club.list.edit' : 'open_events.club.list.setUp')}
          </Link>
        </Button>
      </div>
    </li>
  )
}

function OpenEventsList() {
  const t = useT()
  const query = useOpenEvents()

  let body: React.ReactNode
  if (!query.data && query.isFetching) {
    body = <MemberSkeleton shape="rows" label={t('open_events.club.loading')} />
  } else if (!query.data) {
    body = (
      <ErrorMessage
        label={t('open_events.club.errors.list')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('open_events.club.actions.retry')}
          </Button>
        }
      />
    )
  } else if (query.data.items.length === 0) {
    body = (
      <p className="text-muted-foreground" data-testid="open-events-empty">
        {t('open_events.club.list.empty')}
      </p>
    )
  } else {
    body = (
      <ul className="flex flex-col gap-3">
        {query.data.items.map((item) => (
          <EventCard key={item.clubEventId} item={item} />
        ))}
      </ul>
    )
  }

  return (
    <section
      className="flex flex-col gap-4"
      aria-labelledby="open-events-list-heading"
      aria-busy={query.isFetching}
      data-testid="open-events-list"
    >
      <h1 id="open-events-list-heading" className="text-xl font-semibold">
        {t('open_events.club.list.title')}
      </h1>
      {body}
      {query.data && query.data.total > query.data.items.length ? (
        <p className="text-muted-foreground text-sm">
          {t('open_events.club.list.more', { shown: query.data.items.length, total: query.data.total })}
        </p>
      ) : null}
    </section>
  )
}

export function OpenEventsListPage() {
  return <OpenEventsClubFrame>{() => <OpenEventsList />}</OpenEventsClubFrame>
}
