export const metadata = {
  requireAuth: true,
  requireFeatures: ['club_documents.manage'],
  pageTitle: 'Document',
  pageTitleKey: 'club_documents.panel.edit.title',
  pageGroup: 'Club',
  pageGroupKey: 'club_core.nav.group',
  navHidden: true,
  breadcrumb: [
    { label: 'Declarations and rules', labelKey: 'club_documents.nav.documents', href: '/backend/club/documents' },
    { label: 'Document', labelKey: 'club_documents.panel.edit.title' },
  ],
}
