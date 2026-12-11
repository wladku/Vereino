// The operator's usage statistics (operator usage statistics spec *UI architecture*: group "Operator" → "Pilots",
// "Usage", "Size tiers"; REQ-US03; #1396). Only the `operator` role of the operator tenant holds `pilot_register.view`;
// the routes refuse any other tenant.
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
