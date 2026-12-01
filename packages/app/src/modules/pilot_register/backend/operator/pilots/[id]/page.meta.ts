// One club of the pilot register (pilot register spec *UI* → Club pilot; #993); reached from the list only.
export const metadata = {
  requireAuth: true,
  requireFeatures: ['pilot_register.view'],
  pageTitle: 'Club pilot',
  pageTitleKey: 'pilot_register.detail.title',
  pageGroup: 'Operator',
  pageGroupKey: 'pilot_register.nav.group',
  pageOrder: 11,
  icon: 'clipboard-list',
  navHidden: true,
  breadcrumb: [{ label: 'Pilots', labelKey: 'pilot_register.page.title', href: '/backend/operator/pilots' }],
}
