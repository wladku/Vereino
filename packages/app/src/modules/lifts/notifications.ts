import type { NotificationTypeDefinition } from '@open-mercato/shared/modules/notifications/types'
import { LIFTS_NOTICE_KINDS, liftsTemplateId, type LiftsNoticeKind } from './emails/templates'

const SEVERITY: Partial<Record<LiftsNoticeKind, 'info' | 'warning' | 'success'>> = {
  agreed: 'success',
  declined: 'warning',
  withdrawn: 'warning',
  ended: 'warning',
  returned: 'warning',
  changed: 'warning',
  session_cancelled: 'warning',
  session_moved: 'warning',
  disabled: 'warning',
}

/**
 * The in-app types of `lifts` (parent lifts spec REQ-LF10; #922), one per e-mail template (DD-M07: the dispatch sends
 * both). The stored title and body are generic keys: they name no child, place or phone. The link opens Today, where
 * the lifts tile lists the next lift and the decisions waiting.
 */
export const notificationTypes: NotificationTypeDefinition[] = LIFTS_NOTICE_KINDS.map((kind) => ({
  type: liftsTemplateId(kind),
  module: 'lifts',
  channels: ['in_app'],
  titleKey: `lifts.notifications.${kind}.title`,
  bodyKey: `lifts.notifications.${kind}.body`,
  icon: 'car',
  severity: SEVERITY[kind] ?? 'info',
  category: 'lifts',
  linkHref: '/club',
  actions: [],
}))

export default notificationTypes
