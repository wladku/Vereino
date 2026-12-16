'use client'
// `/club/notifications` — the member's in-app notifications on the phone (#1665): the caller's own notices from every
// module, newest first, 20 at a time with "Show more", each with its title, text, time and an "Unread" mark. Opening a
// notice that links somewhere marks it read and follows the link; one without a link offers "Mark as read". "Mark all as
// read" clears the rest. Reads and writes go to the platform's `notifications` routes, which answer only the caller's
// own notifications in the request's tenant and organization. States: loading, error with retry, empty. Phone-first.
import * as React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import type { NotificationDto } from '@open-mercato/shared/modules/notifications/types'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { localizeNotificationCopy } from '@open-mercato/ui/backend/notifications/localizeNotification'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { MemberSkeleton, StatusTag } from '@vereino/ui'
import { formatDateTime } from '../client-helpers'
import {
  NOTIFICATIONS_LIST_QUERY_KEY,
  NOTIFICATIONS_UNREAD_QUERY_KEY,
  fetchNotificationPage,
  markAllNotificationsRead,
  markNotificationRead,
} from './notifications-client'
import { MessagesClubFrame } from './MessagesClubFrame'

const CARD_CLASS = 'bg-card flex min-h-11 flex-col gap-1 rounded-lg border p-3'
const LINK_CARD_CLASS = `${CARD_CLASS} hover:bg-accent focus-visible:focus-indicator outline-none`

function useNotificationList() {
  return useInfiniteQuery({
    queryKey: NOTIFICATIONS_LIST_QUERY_KEY,
    queryFn: ({ pageParam }) => fetchNotificationPage(pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    retry: 1,
  })
}

function NotificationCopy({ notification }: { notification: NotificationDto }) {
  const t = useT()
  const locale = useLocale()
  const unread = notification.status === 'unread'
  const copy = localizeNotificationCopy(notification, t)
  return (
    <>
      <span className="flex flex-wrap items-center gap-2">
        {unread ? (
          <span data-testid="club-notification-unread">
            <StatusTag status="info">{t('communication.notifications.unread')}</StatusTag>
          </span>
        ) : null}
        <span className={unread ? 'font-semibold break-words' : 'break-words'} data-testid="club-notification-title">
          {copy.title}
        </span>
      </span>
      {copy.body ? (
        <span className="text-sm break-words" data-testid="club-notification-body">
          {copy.body}
        </span>
      ) : null}
      <span className="text-muted-foreground text-sm">{formatDateTime(notification.createdAt, locale)}</span>
    </>
  )
}

function NotificationEntry({
  notification,
  onRead,
  busy,
}: {
  notification: NotificationDto
  onRead: (id: string) => Promise<void>
  busy: boolean
}) {
  const t = useT()
  const router = useRouter()
  const unread = notification.status === 'unread'
  const common = {
    'data-testid': 'club-notification',
    'data-unread': unread ? 'true' : 'false',
    'data-notification-type': notification.type,
  }
  if (notification.linkHref) {
    const href = notification.linkHref
    // A read failure never blocks the way to the notice's page; the mark stays until the next read.
    const open = async (event: React.MouseEvent<HTMLAnchorElement>) => {
      if (!unread || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
      event.preventDefault()
      await onRead(notification.id).catch(() => undefined)
      router.push(href)
    }
    return (
      <Link href={href} className={LINK_CARD_CLASS} onClick={(event) => void open(event)} {...common}>
        <NotificationCopy notification={notification} />
      </Link>
    )
  }
  return (
    <div className={CARD_CLASS} {...common}>
      <NotificationCopy notification={notification} />
      {unread ? (
        <div>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={busy}
            onClick={() => void onRead(notification.id).catch(() => undefined)}
            data-testid="club-notification-mark-read"
          >
            {t('communication.notifications.markRead')}
          </Button>
        </div>
      ) : null}
    </div>
  )
}

function NotificationList() {
  const t = useT()
  const queryClient = useQueryClient()
  const query = useNotificationList()
  const refresh = React.useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_LIST_QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_UNREAD_QUERY_KEY }),
    ])
  }, [queryClient])
  const markOne = useMutation({
    mutationFn: markNotificationRead,
    onSuccess: refresh,
    onError: () => {
      flash(t('communication.notifications.errors.markRead'), 'error')
    },
  })
  const markAll = useMutation({
    mutationFn: markAllNotificationsRead,
    onSuccess: refresh,
    onError: () => {
      flash(t('communication.notifications.errors.markRead'), 'error')
    },
  })

  const items = query.data?.pages.flatMap((page) => page.items) ?? []
  const hasUnread = items.some((item) => item.status === 'unread')
  let body: React.ReactNode
  if (!query.data && query.isFetching) {
    body = <MemberSkeleton shape="rows" label={t('communication.notifications.loading')} />
  } else if (!query.data) {
    body = (
      <ErrorMessage
        label={t('communication.notifications.errors.load')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('communication.actions.retry')}
          </Button>
        }
      />
    )
  } else if (items.length === 0) {
    body = (
      <p className="text-muted-foreground" data-testid="club-notifications-empty">
        {t('communication.notifications.empty')}
      </p>
    )
  } else {
    body = (
      <>
        <ul className="flex flex-col gap-2" data-testid="club-notifications">
          {items.map((notification) => (
            <li key={notification.id}>
              <NotificationEntry
                notification={notification}
                onRead={(id) => markOne.mutateAsync(id)}
                busy={markOne.isPending}
              />
            </li>
          ))}
        </ul>
        {query.hasNextPage ? (
          <div>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
              data-testid="club-notifications-more"
            >
              {t('communication.notifications.more')}
            </Button>
          </div>
        ) : null}
      </>
    )
  }
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t('communication.notifications.title')}</h1>
        {hasUnread ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={markAll.isPending}
            onClick={() => {
              markAll.mutate()
            }}
            data-testid="club-notifications-mark-all"
          >
            {t('communication.notifications.markAllRead')}
          </Button>
        ) : null}
      </div>
      {body}
    </>
  )
}

export function ClubNotificationsPage() {
  return <MessagesClubFrame>{() => <NotificationList />}</MessagesClubFrame>
}
