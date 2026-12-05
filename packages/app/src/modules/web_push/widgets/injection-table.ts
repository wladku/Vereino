import type { ModuleInjectionTable } from '@open-mercato/shared/modules/widgets/injection'

/**
 * `web_push` injection table (web push spec Q-WP02 item 2; #1123): the "Notifications" section on `people`'s
 * `/club/profile` (`vereino:club:profile:sections`) and the one-time push offer on Today (`vereino:club:today:sections`,
 * first in the grid; #1124), so `people` never imports push code; the panel user menu's "Push notifications" item
 * (`menu:topbar:profile-dropdown`, #1125).
 */
export const injectionTable: ModuleInjectionTable = {
  'vereino:club:profile:sections': [{ widgetId: 'web_push.injection.profile-push', priority: 100 }],
  'vereino:club:today:sections': [{ widgetId: 'web_push.injection.today-push', priority: 120 }],
  'menu:topbar:profile-dropdown': [{ widgetId: 'web_push.injection.profile-push-menu', priority: 89 }],
}

export default injectionTable
