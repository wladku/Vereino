// The comparison of the usage groups (operator usage statistics spec *UI* → comparison, REQ-US04; #1397); reached from
// Operator › Usage ("Compare").
export const metadata = {
  requireAuth: true,
  requireFeatures: ['pilot_register.view'],
  pageTitle: 'Compare groups',
  pageTitleKey: 'pilot_register.usage.summary.title',
  pageGroup: 'Operator',
  pageGroupKey: 'pilot_register.nav.group',
  pageOrder: 16,
  icon: 'activity',
  navHidden: true,
  breadcrumb: [{ label: 'Usage', labelKey: 'pilot_register.usage.title', href: '/backend/operator/usage' }],
}
