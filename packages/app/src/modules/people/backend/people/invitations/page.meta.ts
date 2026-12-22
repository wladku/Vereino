// Family invitations after the import spec phase 1 (DD-FI09; #1846): People → Invitations, after Imports.
export const metadata = {
  requireAuth: true,
  requireFeatures: ['people.accounts.manage'],
  pageTitle: 'Invitations',
  pageTitleKey: 'people.invitations.bulk.nav',
  pageGroup: 'People',
  pageGroupKey: 'people.nav.group',
  pageOrder: 25,
  icon: 'mail',
  breadcrumb: [
    { label: 'People', labelKey: 'people.persons.title', href: '/backend/people/persons' },
    { label: 'Invitations', labelKey: 'people.invitations.bulk.nav' },
  ],
}
