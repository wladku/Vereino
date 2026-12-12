export const metadata = {
  requireAuth: true,
  requireFeatures: ['payments.view'],
  pageTitle: 'Course overview',
  pageTitleKey: 'payments.course.overview.title',
  pageGroup: 'Finance',
  pageGroupKey: 'payments.nav.group',
  navHidden: true,
  breadcrumb: [
    { label: 'Fees and discounts', labelKey: 'payments.fees.title', href: '/backend/payments/fees' },
    { label: 'Course overview', labelKey: 'payments.course.overview.title' },
  ],
}
