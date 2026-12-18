// Participation declarations spec *UI and Interaction Contracts*, *UI architecture* (Klub → Deklaracje i regulaminy;
// REQ-PD01; #1697): the club administrator's list of the club's documents.
export const metadata = {
  requireAuth: true,
  requireFeatures: ['club_documents.manage'],
  pageTitle: 'Declarations and rules',
  pageTitleKey: 'club_documents.nav.documents',
  pageGroup: 'Club',
  pageGroupKey: 'club_core.nav.group',
  pageOrder: 35,
  icon: 'file-check',
  breadcrumb: [{ label: 'Declarations and rules', labelKey: 'club_documents.nav.documents' }],
}
