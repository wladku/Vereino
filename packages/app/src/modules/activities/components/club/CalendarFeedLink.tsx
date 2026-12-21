'use client'
// "Add to my phone's calendar" on `/club/calendar` (calendar subscription feed spec *UI* row `/club/calendar`,
// REQ-CF01; #1827): a text link to the profile's "Calendar on your phone" section, shown only while the feed is
// available to the member (the switch is on and they hold a perspective, or they already have a feed).
import * as React from 'react'
import Link from 'next/link'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { CALENDAR_FEED_SECTION_ID, fetchCalendarFeed } from './calendar-feed-client'

export function CalendarFeedLink() {
  const t = useT()
  const [shown, setShown] = React.useState(false)
  React.useEffect(() => {
    let alive = true
    void fetchCalendarFeed().then((state) => {
      if (!alive || !state) return
      const { available, feed } = state
      setShown(available.enabled && (feed !== null || available.self || available.wards))
    })
    return () => {
      alive = false
    }
  }, [])
  if (!shown) return null
  return (
    <Link
      href={`/club/profile#${CALENDAR_FEED_SECTION_ID}`}
      className="text-primary inline-flex min-h-11 items-center text-sm font-medium underline-offset-2 hover:underline"
      data-testid="club-calendar-feed-link"
    >
      {t('activities.calendarFeed.calendarLink')}
    </Link>
  )
}
