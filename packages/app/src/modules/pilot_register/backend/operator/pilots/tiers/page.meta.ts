// The operator's size tiers (pilot register spec *UI architecture*: group "Operator" → "Size tiers", REQ-PR07; #994).
// Only the `operator` role of the operator tenant holds `pilot_register.view`; the routes refuse any other tenant.
export const metadata = {
  requireAuth: true,
  requireFeatures: ['pilot_register.view'],
  pageTitle: 'Size tiers',
  pageTitleKey: 'pilot_register.tiers.title',
  pageGroup: 'Operator',
  pageGroupKey: 'pilot_register.nav.group',
  pageOrder: 20,
  icon: 'layers',
  breadcrumb: [{ label: 'Pilots', labelKey: 'pilot_register.page.title', href: '/backend/operator/pilots' }],
}
