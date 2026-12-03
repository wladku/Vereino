// `/backend/open_events/entries` (open tournaments spec B-OE1, REQ-OE07; #1112): the entries of every club event the
// caller organises, with the event, category, state and tier filters.
export const metadata = {
  requireAuth: true,
  requireFeatures: ['open_events.entries.manage'],
  pageTitle: 'Open event entries',
  pageTitleKey: 'open_events.backend.title',
  pageGroup: 'Classes',
  pageGroupKey: 'groups.nav.group',
  pageOrder: 26,
  icon: 'trophy',
  breadcrumb: [{ label: 'Open event entries', labelKey: 'open_events.backend.title' }],
}
