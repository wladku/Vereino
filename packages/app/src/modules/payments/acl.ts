// ACL features of `payments` used by phase 4 steps 2, 3, 4, 8 and 9 (payments spec *Users, Permissions, and Scope*;
// issues #108, #109, #110, #114, #115). The club administrator holds them through `payments.*` (`@vereino/core`
// `roleCatalogue`); the payer role `vereino_payer` holds `payments.view_own` and `payments.pay_online` (a minor never
// passes the R10 gate `people.paymentsGate`, even with the feature). The treasurer role `vereino_treasurer` (DD-33,
// #245) holds `payments.view`, `payments.manage`, `payments.bank.import`, `payments.cash.record`, `payments.cash.settle`
// and `payments.orders.manage`. `payments.cash.record` is "Accept cash" (REQ-031); its command requires the club
// administrator's or the treasurer's grant, like every club-wide `payments` write, and the coach's own path
// (`payments.groups.collect`, DD-31, DD-32) with E07-S10 (#117). `payments.orders.manage` is the order campaigns of
// E07-S08 (#115), also the treasurer's. `payments.bank.import` is the statement import of E07-S06 (#113):
// the file, its transfers and the decisions on them, the club administrator's and the treasurer's.
// `payments.orders.place` is the guardian's kit order of E07-S09 (#116), held by `vereino_payer`. The coach features
// of E07-S10 (#117, DD-31, DD-32) are "My groups' payments": `payments.groups.view` reads the charges of the children
// of the caller's groups, `payments.groups.collect` accepts cash for them, reminds payers and hands over kit; both are
// held by `vereino_coach` and `vereino_coordinator` (`@vereino/core` `roleCatalogue`), and the scope stays the grants'.
// `payments.cash.settle` is B-33 "Cash to settle" of E07-S11 (#118): who holds the club's cash and accepting a
// handover; cash accepted by a holder of it goes straight to the club. The club administrator's and the treasurer's
// (#245). `payments.course_leaves.manage` is the leave settlement of a course (course fees spec phase 4, #1492):
// confirming, editing or waiving it, the club administrator's and the treasurer's.
export const features = [
  { id: 'payments.view', title: 'View charges', module: 'payments' },
  {
    id: 'payments.manage',
    title: 'Manage fee schedules, discounts, payment settings, charge generation and online refunds',
    module: 'payments',
    dependsOn: ['payments.view'],
  },
  { id: 'payments.view_own', title: 'View the charges I pay', module: 'payments' },
  {
    id: 'payments.pay_online',
    title: 'Pay my charges online',
    module: 'payments',
    dependsOn: ['payments.view_own'],
  },
  { id: 'payments.cash.record', title: 'Accept cash with a numbered receipt', module: 'payments' },
  {
    id: 'payments.bank.import',
    title: 'Import bank statements and decide on the matched transfers',
    module: 'payments',
    dependsOn: ['payments.view'],
  },
  {
    id: 'payments.orders.manage',
    title: 'Manage order campaigns (kit order forms, stages, supplier summary, reminders)',
    module: 'payments',
    dependsOn: ['payments.view'],
  },
  {
    id: 'payments.orders.place',
    title: 'Order kit for my children (and myself) and change or cancel the order before the deadline',
    module: 'payments',
    dependsOn: ['payments.view_own'],
  },
  {
    id: 'payments.cash.settle',
    title: "See who holds the club's cash and accept cash handovers",
    module: 'payments',
    dependsOn: ['payments.view'],
  },
  { id: 'payments.groups.view', title: "View my groups' fees and kit orders", module: 'payments' },
  {
    id: 'payments.groups.collect',
    title: "Accept cash for my groups' charges, remind payers and hand over kit",
    module: 'payments',
    dependsOn: ['payments.groups.view'],
  },
  {
    id: 'payments.course_leaves.manage',
    title: 'Confirm, edit or waive the settlement of a child leaving a course mid-term',
    module: 'payments',
    dependsOn: ['payments.view'],
  },
]

export default features
