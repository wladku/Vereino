import type { NotificationTypeDefinition } from '@open-mercato/shared/modules/notifications/types'
import {
  CLUB_SETTINGS_PATH,
  OPERATOR_PILOT_ENDING_TEMPLATE,
  OPERATOR_PILOT_LAPSE_TEMPLATE,
  PILOT_ENDING_TEMPLATE,
  PILOT_LAPSE_TEMPLATE,
  USAGE_PATH,
  USAGE_QUIET_BACK_TEMPLATE,
  USAGE_QUIET_REMINDER_TEMPLATE,
  USAGE_QUIET_STARTED_TEMPLATE,
  USAGE_WEEKLY_TEMPLATE,
} from './emails/templates'

/**
 * The in-app types of `pilot_register` (pilot register spec *Events, Jobs, Notifications*, REQ-PR08; #995), one per
 * e-mail template (DD-M07: the dispatch sends both). The stored title and body are generic keys (the notifications
 * tables are not encrypted); the club settings' "Pilot" section shows the dates. The operator's type exists because
 * every template names one; the operator's copy goes to a bare address, e-mail only, so it is never shown in-app.
 * Phase 4 (#1027) adds the lapse notices, `pilot_register.pilot_lapse` and the operator's twin. The operator usage
 * statistics (#1397) add the quiet e-mails and the weekly summary: e-mail only to a bare address, never shown in-app.
 */
export const notificationTypes: NotificationTypeDefinition[] = [
  {
    type: PILOT_ENDING_TEMPLATE,
    module: 'pilot_register',
    channels: ['in_app'],
    titleKey: 'pilot_register.notifications.pilotEnding.title',
    bodyKey: 'pilot_register.notifications.pilotEnding.body',
    icon: 'calendar-clock',
    severity: 'warning',
    category: 'pilot_register',
    linkHref: CLUB_SETTINGS_PATH,
    actions: [],
  },
  {
    type: OPERATOR_PILOT_ENDING_TEMPLATE,
    module: 'pilot_register',
    channels: ['in_app'],
    titleKey: 'pilot_register.notifications.operatorPilotEnding.title',
    bodyKey: 'pilot_register.notifications.operatorPilotEnding.body',
    icon: 'calendar-clock',
    severity: 'info',
    category: 'pilot_register',
    linkHref: '/backend/operator/pilots',
    actions: [],
  },
  {
    type: PILOT_LAPSE_TEMPLATE,
    module: 'pilot_register',
    channels: ['in_app'],
    titleKey: 'pilot_register.notifications.pilotLapse.title',
    bodyKey: 'pilot_register.notifications.pilotLapse.body',
    icon: 'calendar-clock',
    severity: 'warning',
    category: 'pilot_register',
    linkHref: CLUB_SETTINGS_PATH,
    actions: [],
  },
  {
    type: OPERATOR_PILOT_LAPSE_TEMPLATE,
    module: 'pilot_register',
    channels: ['in_app'],
    titleKey: 'pilot_register.notifications.operatorPilotLapse.title',
    bodyKey: 'pilot_register.notifications.operatorPilotLapse.body',
    icon: 'calendar-clock',
    severity: 'info',
    category: 'pilot_register',
    linkHref: '/backend/operator/pilots',
    actions: [],
  },
  ...[USAGE_QUIET_STARTED_TEMPLATE, USAGE_QUIET_REMINDER_TEMPLATE, USAGE_QUIET_BACK_TEMPLATE, USAGE_WEEKLY_TEMPLATE].map(
    (type): NotificationTypeDefinition => ({
      type,
      module: 'pilot_register',
      channels: ['in_app'],
      titleKey: 'pilot_register.notifications.usage.title',
      bodyKey: 'pilot_register.notifications.usage.body',
      icon: 'activity',
      severity: 'info',
      category: 'pilot_register',
      linkHref: USAGE_PATH,
      actions: [],
    }),
  ),
]

export default notificationTypes
