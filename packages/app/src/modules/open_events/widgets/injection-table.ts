import type { ModuleInjectionTable } from '@open-mercato/shared/modules/widgets/injection'

/**
 * `open_events` injection table (open tournaments spec P-OE1, DD-OE04; #1111): the sign-up block on `club_core`'s
 * public club event page (spot `vereino:public:event:actions`, rendered once after the description), so `club_core`
 * does not import `open_events`, and the "Open events" tile of `people`'s member Today page (M-OE1, #1112).
 */
export const injectionTable: ModuleInjectionTable = {
  'vereino:public:event:actions': [{ widgetId: 'open_events.injection.event-signup', priority: 100 }],
  'vereino:club:today:sections': [{ widgetId: 'open_events.injection.club-today', priority: 90 }],
}

export default injectionTable
