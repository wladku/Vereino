'use client'
// The member side of in-app notifications (#1665): the reads and writes of the bell on the member header and of
// `/club/notifications`, on the platform's own `notifications` routes. Those routes answer only the caller's own
// notifications in the request's tenant and organization (`recipientUserId` + read scope), so nothing here takes a scope.
import type { NotificationDto } from '@open-mercato/shared/modules/notifications/types'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { OWN_FORBIDDEN_HEADERS, nullWhenForbidden } from '@vereino/ui'

export const CLUB_NOTIFICATIONS_HREF = '/club/notifications'

/** The bell's count; the page invalidates it after a read. */
export const NOTIFICATIONS_UNREAD_QUERY_KEY = ['club-notifications-unread'] as const
/** The page's list (every page of it). */
export const NOTIFICATIONS_LIST_QUERY_KEY = ['club-notifications'] as const

export const NOTIFICATIONS_PAGE_SIZE = 20

export type ClubNotificationPage = {
  items: NotificationDto[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

class NotificationsCallError extends Error {
  constructor(readonly status: number) {
    super(`notifications call failed (${String(status)})`)
  }
}

/**
 * The bell's count on every member page; `null` when refused (the club access state of a lapsed club answers 403 to
 * every module route, #1727), so the refusal never reaches react-query's "Access denied" flash.
 */
export function fetchUnreadCount(): Promise<number | null> {
  return nullWhenForbidden(async () => {
    const call = await apiCall<{ unreadCount?: unknown }>('/api/notifications/unread-count', {
      headers: { ...OWN_FORBIDDEN_HEADERS },
    })
    const count = call.result?.unreadCount
    if (!call.ok || typeof count !== 'number') throw new NotificationsCallError(call.status)
    return count
  })
}

export async function fetchNotificationPage(page: number): Promise<ClubNotificationPage> {
  const call = await apiCall<ClubNotificationPage>(
    `/api/notifications?page=${String(page)}&pageSize=${String(NOTIFICATIONS_PAGE_SIZE)}`,
  )
  if (!call.ok || !Array.isArray(call.result?.items)) throw new NotificationsCallError(call.status)
  return call.result
}

export async function markNotificationRead(id: string): Promise<void> {
  const call = await apiCall(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'PUT' })
  if (!call.ok) throw new NotificationsCallError(call.status)
}

export async function markAllNotificationsRead(): Promise<void> {
  const call = await apiCall('/api/notifications/mark-all-read', { method: 'PUT' })
  if (!call.ok) throw new NotificationsCallError(call.status)
}

/** The badge text: the count, capped at "99+". */
export function unreadBadgeText(count: number): string {
  return count > 99 ? '99+' : String(count)
}
