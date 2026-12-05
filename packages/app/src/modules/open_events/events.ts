import { createModuleEvents } from '@open-mercato/shared/modules/events'

/**
 * Events of `open_events` (open tournaments spec *Events, Jobs, Notifications*; #1111): payloads carry ids only (S4.6).
 * Phase 1 emits `open_events.event.saved` when an organiser saves the sign-up settings of a club event; phase 2 (#1112)
 * the confirmation, decision, withdrawal and cancellation of an entry.
 */
const events = [
  { id: 'open_events.event.saved', label: 'Open event saved', entity: 'open_event', category: 'crud' },
  // Phase 2 (#1112): the life of an entry; ids and states only.
  { id: 'open_events.entry.confirmed', label: 'Entry confirmed', entity: 'entry', category: 'custom' },
  { id: 'open_events.entry.decided', label: 'Entry decided', entity: 'entry', category: 'custom' },
  { id: 'open_events.entry.withdrawn', label: 'Entry withdrawn', entity: 'entry', category: 'custom' },
  { id: 'open_events.entry.cancelled', label: 'Entry cancelled', entity: 'entry', category: 'custom' },
] as const

export const eventsConfig = createModuleEvents({ moduleId: 'open_events', events })

/** Type-safe emitter for `open_events` events. */
export const emitOpenEventsEvent = eventsConfig.emit

export type OpenEventsEventId = (typeof events)[number]['id']

export default eventsConfig
