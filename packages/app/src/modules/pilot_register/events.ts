import { createModuleEvents } from '@open-mercato/shared/modules/events'

/**
 * Events of `pilot_register` (pilot register spec *Events, Jobs, Notifications*; #993): payloads carry the row id,
 * the club organization id, dates and the status only (S4.6). No consumer yet (future invoicing).
 */
const events = [
  { id: 'pilot_register.pilot.created', label: 'Pilot row created', entity: 'pilot', category: 'custom' },
  { id: 'pilot_register.pilot.started', label: 'Pilot started', entity: 'pilot', category: 'custom' },
  { id: 'pilot_register.pilot.updated', label: 'Pilot updated', entity: 'pilot', category: 'custom' },
  { id: 'pilot_register.pilot.status_changed', label: 'Pilot status changed', entity: 'pilot', category: 'custom' },
  // Phase 2 (#994): the monthly count of a club was stored; payload ids, the month, the count and the tier label.
  {
    id: 'pilot_register.pilot.snapshot_recorded',
    label: 'Monthly count recorded',
    entity: 'pilot',
    category: 'custom',
  },
] as const

export const eventsConfig = createModuleEvents({ moduleId: 'pilot_register', events })

export const emitPilotRegisterEvent = eventsConfig.emit

export type PilotRegisterEventId = (typeof events)[number]['id']

export default eventsConfig
