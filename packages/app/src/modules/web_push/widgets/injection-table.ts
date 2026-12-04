import type { ModuleInjectionTable } from '@open-mercato/shared/modules/widgets/injection'

/**
 * `web_push` injection table (web push spec Q-WP02 item 2; #1123): the "Notifications" section on `people`'s
 * `/club/profile` (`vereino:club:profile:sections`), so `people` never imports push code.
 */
export const injectionTable: ModuleInjectionTable = {
  'vereino:club:profile:sections': [{ widgetId: 'web_push.injection.profile-push', priority: 100 }],
}

export default injectionTable
