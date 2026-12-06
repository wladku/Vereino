import type { NotificationTypeDefinition } from '@open-mercato/shared/modules/notifications/types'
import { DUTIES_NOTICE_KINDS, dutiesTemplateId, type DutiesNoticeKind } from './emails/templates'

const SEVERITY: Partial<Record<DutiesNoticeKind, 'info' | 'warning' | 'success'>> = {
  cancelled: 'warning',
  moved: 'warning',
  place_changed: 'warning',
  released: 'warning',
  disabled: 'warning',
  volunteer_left: 'warning',
  volunteer_ineligible: 'warning',
  swap_requested: 'warning',
  unfilled: 'warning',
  swapped: 'success',
  accepted: 'success',
  declined: 'warning',
  expired: 'warning',
}

/**
 * The in-app types of `duties` (volunteer duty spec VD-D07; #1126), one per e-mail template (the dispatch sends both).
 * The stored title and body are generic keys: they name no child, phone or note. Each notice links to the session page
 * of its slot (the templates' `inAppLink`); `linkHref` is only the fallback.
 */
export const notificationTypes: NotificationTypeDefinition[] = DUTIES_NOTICE_KINDS.map((kind) => ({
  type: dutiesTemplateId(kind),
  module: 'duties',
  channels: ['in_app'],
  titleKey: `duties.notifications.${kind}.title`,
  bodyKey: `duties.notifications.${kind}.body`,
  icon: 'hand-helping',
  severity: SEVERITY[kind] ?? 'info',
  category: 'duties',
  linkHref: '/club',
  actions: [],
}))

export default notificationTypes
