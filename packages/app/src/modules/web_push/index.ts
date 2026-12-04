import type { ModuleInfo } from '@open-mercato/shared/modules/registry'

export const metadata: ModuleInfo = {
  name: 'web_push',
  title: 'Push notifications',
  version: '0.1.0',
  description:
    'Push notifications in the installed web app (web push spec, D-053; #1123): device subscriptions, per-person categories and quiet hours, and an outbox that copies allow-listed in-app notifications to the browsers’ push services with VAPID.',
  author: 'Vereino',
  license: 'AGPL-3.0-only',
  // The club's time zone from `club_core`; sessions come from `activities` through its optional DI contract
  // `activities.occurrenceFacts`, the source notifications from the platform `notifications` module.
  requires: ['club_core'],
}
