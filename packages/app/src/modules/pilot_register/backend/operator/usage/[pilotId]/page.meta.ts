// One club's usage over time (operator usage statistics spec *UI* → Club usage, REQ-US05; #1397); reached from the
// usage list, a quiet e-mail or the register row.
export const metadata = {
  requireAuth: true,
  requireFeatures: ['pilot_register.view'],
  pageTitle: 'Club usage',
  pageTitleKey: 'pilot_register.usage.detail.title',
  pageGroup: 'Operator',
  pageGroupKey: 'pilot_register.nav.group',
  pageOrder: 17,
  icon: 'activity',
  navHidden: true,
  breadcrumb: [{ label: 'Usage', labelKey: 'pilot_register.usage.title', href: '/backend/operator/usage' }],
}
