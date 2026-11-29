import { createModuleEvents } from '@open-mercato/shared/modules/events'

/**
 * Events of `lifts` (parent lifts spec *Events, Jobs, Notifications*; #922): payloads carry ids, the direction and the
 * acting side only, never a name, a place or a phone (S4.6). The notifications subscriber reads them post-commit.
 */
const events = [
  { id: 'lifts.offer.created', label: 'Lift offer created', entity: 'offer', category: 'custom' },
  { id: 'lifts.offer.updated', label: 'Lift offer updated', entity: 'offer', category: 'custom' },
  { id: 'lifts.offer.withdrawn', label: 'Lift offer withdrawn', entity: 'offer', category: 'custom' },
  { id: 'lifts.request.created', label: 'Lift request created', entity: 'request', category: 'custom' },
  { id: 'lifts.request.withdrawn', label: 'Lift request withdrawn', entity: 'request', category: 'custom' },
  { id: 'lifts.request.declined', label: 'Lift request declined', entity: 'request', category: 'custom' },
  { id: 'lifts.request.proposed', label: 'Lift proposed', entity: 'request', category: 'custom' },
  { id: 'lifts.request.sent', label: 'Lift request sent again', entity: 'request', category: 'custom' },
  { id: 'lifts.proposal.declined', label: 'Lift proposal declined', entity: 'request', category: 'custom' },
  { id: 'lifts.lift.agreed', label: 'Lift agreed', entity: 'request', category: 'custom' },
  { id: 'lifts.lift.ended', label: 'Lift ended', entity: 'request', category: 'custom' },
  { id: 'lifts.lift.confirmed', label: 'Lift confirmed after a change', entity: 'request', category: 'custom' },
] as const

export const eventsConfig = createModuleEvents({ moduleId: 'lifts', events })

/** Type-safe emitter for `lifts` events. */
export const emitLiftsEvent = eventsConfig.emit

export type LiftsEventId = (typeof events)[number]['id']

export default eventsConfig
