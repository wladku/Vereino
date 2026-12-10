// The operator's usage statistics (operator usage statistics spec *UI architecture*: group "Operator" → "Pilots",
// "Usage", "Size tiers"; #1400). Only the `operator` role of the operator tenant holds `pilot_register.view`; the
// route refuses any other tenant.
export const metadata = {
  requireAuth: true,
  requireFeatures: ['pilot_register.view'],
  pageTitle: 'Usage',
  pageTitleKey: 'pilot_register.usage.title',
  pageGroup: 'Operator',
  pageGroupKey: 'pilot_register.nav.group',
  pageOrder: 15,
  icon: 'activity',
}
