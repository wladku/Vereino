import type { NotificationTypeDefinition } from '@open-mercato/shared/modules/notifications/types'
import { OPERATOR_PILOT_ENDING_TEMPLATE, OPERATOR_PILOT_LAPSE_TEMPLATE } from './emails/templates'

/**
 * The in-app types of `pilot_register` (pilot register spec *Events, Jobs, Notifications*, REQ-PR08; #995, #1027), one
 * per operator e-mail template: every template names a type, but the operator's copy goes to a bare address, e-mail
 * only, so it is never shown in-app. The club administrators' types (`pilot_register.pilot_ending`,
 * `pilot_register.pilot_lapse`) are registered by `club_core` with the club access state (#1529).
 */
export const notificationTypes: NotificationTypeDefinition[] = [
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
]

export default notificationTypes
