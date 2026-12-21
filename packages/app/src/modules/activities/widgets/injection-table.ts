import type { ModuleInjectionTable } from '@open-mercato/shared/modules/widgets/injection'

/**
 * `activities` injection table (#32): the calendar and attendance tiles of the member "Today" page, mounted on the
 * spot `vereino:club:today:sections` that `people`'s `/club` page renders, so `people` never imports `activities`; and
 * the Sessions menu count on the platform spot `backend:nav:badges` (navigation spec REQ-N03, #260); and the club's SZSP
 * event type dictionary on `club_core:settings:after-form` (SZSP copy view spec phase 2, #1021), so `club_core` never
 * imports `activities`.
 */
export const injectionTable: ModuleInjectionTable = {
  'vereino:club:today:sections': [
    { widgetId: 'activities.injection.club-today', priority: 100 },
    // Absence notices spec phase 2 (#1421): the open notices of the member and the wards.
    { widgetId: 'activities.injection.club-today-absences', priority: 98 },
  ],
  // Attendance statistics phase 2 (#1706): staff's link to `/club/attendance` among Today's shortcuts.
  'vereino:club:today:more': [{ widgetId: 'activities.injection.club-attendance-link', priority: 75 }],
  'backend:nav:badges': [{ widgetId: 'activities.injection.nav-badge-sessions', priority: 100 }],
  'club_core:settings:after-form': [{ widgetId: 'activities.injection.szsp-dictionary', priority: 110 }],
  // Absence notices spec (#1420): a ward's notices on the ward page, the member's own on the profile page.
  // Attendance statistics phase 3 (#1707): a ward's numbers on the ward page, the member's own on the profile.
  'vereino:club:ward:groups': [
    { widgetId: 'activities.injection.club-ward-absences', priority: 200 },
    { widgetId: 'activities.injection.club-ward-attendance', priority: 190 },
  ],
  'vereino:club:profile:sections': [
    { widgetId: 'activities.injection.club-own-absences', priority: 150 },
    { widgetId: 'activities.injection.club-own-attendance', priority: 140 },
    // Calendar subscription feed spec phase 1 (#1827): "Calendar on your phone", after the notifications section.
    { widgetId: 'activities.injection.profile-calendar-feed', priority: 95 },
  ],
  // Phase 2 (#1421): the group's open absence notices, linked from `groups`' group page.
  // Attendance statistics (E51, #1687): the link to the group's attendance statistics.
  'vereino:club:group:actions': [
    { widgetId: 'activities.injection.club-group-absences', priority: 120 },
    { widgetId: 'activities.injection.club-group-attendance', priority: 110 },
    // #1801: the consenting guardians' contacts, for a coach of the group.
    { widgetId: 'activities.injection.club-group-contacts', priority: 100 },
  ],
}

export default injectionTable
