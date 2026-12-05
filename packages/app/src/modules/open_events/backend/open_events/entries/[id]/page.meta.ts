// `/backend/open_events/entries/[id]` (open tournaments spec B-OE1, M-OE3; #1112): one entry in the back office.
export const metadata = {
  requireAuth: true,
  requireFeatures: ['open_events.entries.manage'],
  pageTitle: 'Entry',
  pageTitleKey: 'open_events.entries.detail.title',
  pageGroup: 'Classes',
  pageGroupKey: 'groups.nav.group',
  navHidden: true,
  breadcrumb: [
    { label: 'Open event entries', labelKey: 'open_events.backend.title', href: '/backend/open_events/entries' },
    { label: 'Entry', labelKey: 'open_events.entries.detail.title' },
  ],
}
