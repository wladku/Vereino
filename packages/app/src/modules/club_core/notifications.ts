import type { NotificationTypeDefinition } from '@open-mercato/shared/modules/notifications/types'
import {
  ACCESS_ENDING_TEMPLATE,
  ACCESS_PAYMENT_OVERDUE_TEMPLATE,
  ACCESS_RESTRICTED_TEMPLATE,
  CLUB_SETTINGS_PATH,
  LEGACY_ACCESS_ENDING_TEMPLATE,
  LEGACY_ACCESS_RESTRICTED_TEMPLATE,
} from './emails/templates'

/**
 * The in-app types of `club_core` (club access state spec *Events, Jobs, Notifications*, REQ-AS03, DD-AS08; #1529), one
 * per e-mail template: the term ending and the restriction notices to the club administrators. The stored title and
 * body are generic keys; the club settings' access section shows the dates. A restriction for an overdue payment has
 * its own type (#1953), so its title names that cause instead of the pilot. The old types of the same notices
 * (`pilot_register.pilot_ending`, `pilot_register.pilot_lapse`) stay registered here so stored notifications still
 * render.
 */
function endingType(type: string): NotificationTypeDefinition {
  return {
    type,
    module: 'club_core',
    channels: ['in_app'],
    titleKey: 'club_core.notifications.accessEnding.title',
    bodyKey: 'club_core.notifications.accessEnding.body',
    icon: 'calendar-clock',
    severity: 'warning',
    category: 'club_core',
    linkHref: CLUB_SETTINGS_PATH,
    actions: [],
  }
}

function restrictedType(
  type: string,
  keyPrefix = 'club_core.notifications.accessRestricted',
): NotificationTypeDefinition {
  return {
    type,
    module: 'club_core',
    channels: ['in_app'],
    titleKey: `${keyPrefix}.title`,
    bodyKey: `${keyPrefix}.body`,
    icon: 'calendar-clock',
    severity: 'warning',
    category: 'club_core',
    linkHref: CLUB_SETTINGS_PATH,
    actions: [],
  }
}

// Each entry names its `type:` constant literally: `web_push`'s allow-list test reads this file as text.
export const notificationTypes: NotificationTypeDefinition[] = [
  { ...endingType(ACCESS_ENDING_TEMPLATE), type: ACCESS_ENDING_TEMPLATE },
  { ...restrictedType(ACCESS_RESTRICTED_TEMPLATE), type: ACCESS_RESTRICTED_TEMPLATE },
  {
    ...restrictedType(ACCESS_PAYMENT_OVERDUE_TEMPLATE, 'club_core.notifications.accessPaymentOverdue'),
    type: ACCESS_PAYMENT_OVERDUE_TEMPLATE,
  },
  { ...endingType(LEGACY_ACCESS_ENDING_TEMPLATE), type: LEGACY_ACCESS_ENDING_TEMPLATE },
  { ...restrictedType(LEGACY_ACCESS_RESTRICTED_TEMPLATE), type: LEGACY_ACCESS_RESTRICTED_TEMPLATE },
]

export default notificationTypes
