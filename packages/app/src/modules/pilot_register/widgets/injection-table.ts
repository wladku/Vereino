import type { ModuleInjectionTable } from '@open-mercato/shared/modules/widgets/injection'

/**
 * `pilot_register` injection table (pilot register spec phase 3, REQ-PR09, REQ-PR10; #995): the pilot banner on top of
 * every backend page while the club decides, and the read-only "Pilot" section of the club settings on the spot
 * `club_core:settings:after-form`, so `club_core` never imports `pilot_register`.
 */
export const injectionTable: ModuleInjectionTable = {
  'backend:layout:top': [{ widgetId: 'pilot_register.injection.pilot-banner', priority: 110 }],
  'club_core:settings:after-form': [{ widgetId: 'pilot_register.injection.pilot-settings', priority: 100 }],
}

export default injectionTable
