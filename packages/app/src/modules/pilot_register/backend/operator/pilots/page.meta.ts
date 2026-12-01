// The operator's pilot register (pilot register spec *UI architecture*: group "Operator" → "Pilots"; #993). Only the
// `operator` role of the operator tenant holds `pilot_register.view`; the routes refuse any other tenant.
export const metadata = {
  requireAuth: true,
  requireFeatures: ['pilot_register.view'],
  pageTitle: 'Pilots',
  pageTitleKey: 'pilot_register.page.title',
  pageGroup: 'Operator',
  pageGroupKey: 'pilot_register.nav.group',
  pageOrder: 10,
  icon: 'clipboard-list',
}
