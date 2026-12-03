import { createModuleEvents } from '@open-mercato/shared/modules/events'

/**
 * Events of `web_push` (web push spec *Events, Jobs, Notifications*; #1123): payloads carry ids only, never an
 * endpoint or a key. No consumer yet.
 */
const events = [
  {
    id: 'web_push.subscription.created',
    label: 'Push subscription created',
    entity: 'subscription',
    category: 'custom',
  },
  {
    id: 'web_push.subscription.removed',
    label: 'Push subscription removed',
    entity: 'subscription',
    category: 'custom',
  },
] as const

export const eventsConfig = createModuleEvents({ moduleId: 'web_push', events })

/** Type-safe emitter for `web_push` events. */
export const emitWebPushEvent = eventsConfig.emit

export type WebPushEventId = (typeof events)[number]['id']

export default eventsConfig
