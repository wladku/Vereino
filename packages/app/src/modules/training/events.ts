import { createModuleEvents } from '@open-mercato/shared/modules/events'

/**
 * Events of `training` (season plan and inspection pack spec phase 3, *API Contracts* → *Events*, AF-4; #2028): the
 * coordinator's review of an outline. Payloads carry ids, the decision and the review time only, never a topic or a
 * note (S4.6); not broadcast to the browser.
 */
const events = [
  {
    id: 'training.outline.submitted',
    label: 'Training outline submitted for review',
    entity: 'outline',
    category: 'custom',
    clientBroadcast: false,
  },
  {
    id: 'training.outline.reviewed',
    label: 'Training outline reviewed (approved or returned)',
    entity: 'outline',
    category: 'custom',
    clientBroadcast: false,
  },
] as const

export const eventsConfig = createModuleEvents({ moduleId: 'training', events })

/** Type-safe emitter for `training` events. */
export const emitTrainingEvent = eventsConfig.emit

export type TrainingEventId = (typeof events)[number]['id']

export default eventsConfig
