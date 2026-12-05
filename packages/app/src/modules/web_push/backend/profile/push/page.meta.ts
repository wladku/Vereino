// The panel page of push notifications (web push spec *UI* → `/backend/profile/push`, REQ-WP12, Q-WP11; #1125): a
// page of the person's own profile (`pageContext: 'profile'`, beside the platform's notification preferences), reached
// from the user menu (`widgets/injection/profile-push-menu`). The icon is a name from the
// panel's registered Lucide set (`smartphone`, unlike the `bell` of the notification preferences, #1171; an
// unregistered name draws a placeholder), kept a literal so the generated
// route metadata stays inline (`settings-prefixes:check`).

export const metadata = {
  requireAuth: true,
  requireFeatures: ['web_push.use'],
  pageTitle: 'Push notifications',
  pageTitleKey: 'web_push.panel.title',
  pageGroup: 'Account',
  pageGroupKey: 'profile.sections.account',
  pageOrder: 31,
  icon: 'smartphone',
  pageContext: 'profile' as const,
  breadcrumb: [
    { label: 'Profile', labelKey: 'web_push.panel.profile' },
    { label: 'Push notifications', labelKey: 'web_push.panel.title' },
  ],
}
