import { InjectionPosition } from '@open-mercato/shared/modules/widgets/injection-position'
import type { InjectionMenuItemWidget } from '@open-mercato/shared/modules/widgets/injection'

/**
 * "Push notifications" in the panel's user menu (web push spec *UI architecture* → staff in the panel, REQ-WP12; #1125),
 * right under the platform's "Notification preferences", opening `/backend/profile/push`. Gated on `web_push.use`, the
 * page's own feature, so nobody sees a dead link.
 */
const widget: InjectionMenuItemWidget = {
  metadata: {
    id: 'web_push.injection.profile-push-menu',
    title: 'Push notifications profile menu item',
  },
  menuItems: [
    {
      id: 'web-push-profile-link',
      labelKey: 'web_push.panel.menu',
      label: 'Push notifications',
      icon: 'BellRing',
      href: '/backend/profile/push',
      features: ['web_push.use'],
      placement: { position: InjectionPosition.After, relativeTo: 'notification-preferences-profile-link' },
    },
  ],
}

export default widget
