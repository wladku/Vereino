export const metadata = {
  requireAuth: true,
  requireFeatures: ['club_documents.manage'],
  pageTitle: 'New document',
  pageTitleKey: 'club_documents.panel.create.title',
  pageGroup: 'Club',
  pageGroupKey: 'club_core.nav.group',
  navHidden: true,
  breadcrumb: [
    { label: 'Declarations and rules', labelKey: 'club_documents.nav.documents', href: '/backend/club/documents' },
    { label: 'New document', labelKey: 'club_documents.panel.create.title' },
  ],
}
