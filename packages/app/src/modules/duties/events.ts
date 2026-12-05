import { createModuleEvents } from '@open-mercato/shared/modules/events'

/**
 * Events of `duties` (volunteer duty spec *Events, Jobs, Notifications*; #1126): payloads carry ids and statuses only,
 * never a name, a note or a phone (S4.6).
 */
const events = [
  { id: 'duties.settings.updated', label: 'Duties settings updated', entity: 'settings', category: 'custom' },
  { id: 'duties.slot.created', label: 'Duty slot created', entity: 'slot', category: 'custom' },
  { id: 'duties.slot.updated', label: 'Duty slot updated', entity: 'slot', category: 'custom' },
  { id: 'duties.slot.cancelled', label: 'Duty slot cancelled', entity: 'slot', category: 'custom' },
  { id: 'duties.signup.created', label: 'Duty sign-up created', entity: 'signup', category: 'custom' },
  { id: 'duties.signup.withdrawn', label: 'Duty sign-up withdrawn', entity: 'signup', category: 'custom' },
  { id: 'duties.signup.released', label: 'Duty volunteer released', entity: 'signup', category: 'custom' },
  // Phase 3 (#1128).
  { id: 'duties.signup.swap_requested', label: 'Duty swap requested', entity: 'signup', category: 'custom' },
  { id: 'duties.signup.swapped', label: 'Duty taken over', entity: 'signup', category: 'custom' },
  { id: 'duties.slot.help_requested', label: 'Duty help requested', entity: 'slot', category: 'custom' },
  // Phase 4 (#1129).
  { id: 'duties.signup.assigned', label: 'Duty assigned', entity: 'signup', category: 'custom' },
  { id: 'duties.signup.accepted', label: 'Duty assignment accepted', entity: 'signup', category: 'custom' },
  { id: 'duties.signup.declined', label: 'Duty assignment declined', entity: 'signup', category: 'custom' },
  { id: 'duties.signup.expired', label: 'Duty assignment expired', entity: 'signup', category: 'custom' },
] as const

export const eventsConfig = createModuleEvents({ moduleId: 'duties', events })

/** Type-safe emitter for `duties` events. */
export const emitDutiesEvent = eventsConfig.emit

export type DutiesEventId = (typeof events)[number]['id']

export default eventsConfig
