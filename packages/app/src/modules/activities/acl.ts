// ACL features of `activities` used by club spec phase 2 steps 3 and 8 (*Users, Permissions, and Scope* → full feature
// list); the attendance check-off (#33) runs on `activities.coach` and the record scope; the coach units report (#96)
// has its two features. `dependsOn` is reported by the platform's ACL editor only; it is not expanded at check time, so the role
// catalogue grants `activities.view` next to `activities.manage` (`@vereino/core` `roleCatalogue`).
export const features = [
  { id: 'activities.view', title: 'View activities and sessions', module: 'activities' },
  {
    id: 'activities.manage',
    title: 'Plan activities and move sessions',
    module: 'activities',
    dependsOn: ['activities.view'],
  },
  { id: 'activities.coach', title: 'Lead and cancel the sessions of own groups', module: 'activities' },
  { id: 'activities.events.create', title: 'Create one-off events for own groups', module: 'activities' },
  // #32: every member holds it (role catalogue `member`); the record scope decides whose declaration it is.
  {
    id: 'activities.attendance.declare',
    title: 'Declare attendance and view attendance statistics for self and wards',
    module: 'activities',
  },
  // #96: the coach units report — the rows of the caller's sections, or only the caller's own row.
  {
    id: 'activities.reports.view',
    title: 'View the coach units report and attendance statistics of own sections',
    module: 'activities',
  },
  {
    id: 'activities.reports.view_own',
    title: 'View own row of the coach units report and attendance statistics of coached groups',
    module: 'activities',
  },
]

export default features
