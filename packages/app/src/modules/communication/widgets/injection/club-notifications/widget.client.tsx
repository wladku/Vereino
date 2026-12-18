'use client'
// The notification bell on the member header (spot `vereino:club:shell:header`; #1665): a link to `/club/notifications`
// with the number of unread in-app notifications (`GET /api/notifications/unread-count`, the caller's own only). The
// route admits every signed-in user, but the club access state of a lapsed club refuses it (#1727): a refused or failed
// read shows the bell without a count.
import * as React from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { Bell } from 'lucide-react'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import {
  CLUB_NOTIFICATIONS_HREF,
  NOTIFICATIONS_UNREAD_QUERY_KEY,
  fetchUnreadCount,
  unreadBadgeText,
} from '../../../components/club/notifications-client'

/** A new notice shows within a minute on an open page. */
const REFRESH_MS = 60_000

export default function ClubNotificationsBellWidget() {
  const t = useT()
  const pathname = usePathname()
  const query = useQuery({
    queryKey: NOTIFICATIONS_UNREAD_QUERY_KEY,
    queryFn: fetchUnreadCount,
    retry: 1,
    refetchInterval: REFRESH_MS,
  })
  const count = query.data ?? 0
  const label =
    count > 0
      ? t('communication.notifications.bellUnread', { count: String(count) })
      : t('communication.notifications.bell')
  const current = pathname === CLUB_NOTIFICATIONS_HREF
  // `-my-1`: the 44 px target overlaps the club bar's own padding instead of growing it, so the bar keeps the 36 px of
  // its text and the phone header stays the bar plus one switcher row (at most 92 px, #1467; E06-S20).
  return (
    <Link
      href={CLUB_NOTIFICATIONS_HREF}
      aria-label={label}
      aria-current={current ? 'page' : undefined}
      title={label}
      className="text-club-accent-foreground hover:bg-club-accent-foreground/10 focus-visible:focus-indicator relative -my-1 inline-flex min-h-11 min-w-11 items-center justify-center rounded-md outline-none"
      data-testid="club-notifications-bell"
      data-count={String(count)}
    >
      <Bell aria-hidden="true" className="size-5" />
      {count > 0 ? (
        <span
          aria-hidden="true"
          className="bg-club-accent-foreground text-club-accent absolute top-1 right-0 min-w-5 rounded-full px-1 text-center text-xs leading-5 font-semibold"
          data-testid="club-notifications-bell-count"
        >
          {unreadBadgeText(count)}
        </span>
      ) : null}
    </Link>
  )
}
