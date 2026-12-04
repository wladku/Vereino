// Finance › Online payment (club payments spec REQ-012b, DD-43; owner decision of 2026-12-03 on #1147): the club
// administrator and the treasurer enter and rotate the club's own Stripe keys. Write-only after saving.
export const metadata = {
  requireAuth: true,
  requireFeatures: ['gateway_stripe.configure'],
  pageTitle: 'Online payment',
  pageTitleKey: 'payments.stripeKeys.title',
  pageGroup: 'Finance',
  pageGroupKey: 'payments.nav.group',
  pageOrder: 50,
  icon: 'credit-card',
  breadcrumb: [{ label: 'Online payment', labelKey: 'payments.stripeKeys.title' }],
}
