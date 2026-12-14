import type { ModuleInjectionTable } from '@open-mercato/shared/modules/widgets/injection'

/**
 * `club_core` injection table: the "Contract" row of the person record's "Staff setup" checklist (people life-cycle
 * spec REQ-L09, J-L07; #312), on the spot `vereino:people:person-record:staff-setup` that `people`'s Roles tab renders —
 * so `people` never imports `club_core`; and the "Add place" dialog of `activities`' club event form (club events spec
 * REQ-T06, B-T2; #378) on the spot `vereino:activities:club-event-form:add-place`; and the offboarding banner on top
 * of every backend page while the club is leaving the instance (many clubs spec REQ-M06; #676); and the club access
 * state (#1529, moved from the pilot register): its banner on top of every backend page and its read-only section of
 * the club settings, on the same spots and priorities as before.
 */
export const injectionTable: ModuleInjectionTable = {
  'backend:layout:top': [
    { widgetId: 'club_core.injection.offboarding-banner', priority: 120 },
    { widgetId: 'club_core.injection.access-banner', priority: 110 },
  ],
  'club_core:settings:after-form': [{ widgetId: 'club_core.injection.access-settings', priority: 100 }],
  'vereino:people:person-record:staff-setup': [{ widgetId: 'club_core.injection.staff-setup-contract', priority: 300 }],
  'vereino:activities:club-event-form:add-place': [
    { widgetId: 'club_core.injection.add-external-place', priority: 100 },
  ],
}

export default injectionTable
