import { asFunction, asValue } from 'awilix'
import type { AppContainer } from '@open-mercato/shared/lib/di/container'
import { registerNotificationTypes } from '@open-mercato/core/modules/notifications/lib/notification-type-registry'
import { clubMilestonesToken, clubStartStepsToken, clubUsageCountsToken } from '@vereino/core'
import { registerGatewayAdapter, registerWebhookHandler } from '@open-mercato/shared/modules/payment_gateways/types'
import {
  createTokenLinkService,
  declareClubJobs,
  registerEmailTemplate,
  registerClubDataContributor,
  registerPilotSeedContributor,
} from '@/modules/foundation'
import { OrderLink } from './data/entities'
import {
  cashHandoverConfirmedTemplate,
  cashHandoverRejectedTemplate,
  cashHandoverReminderTemplate,
  cashHandoverSentTemplate,
  courseLeaveProposedTemplate,
  cashHandoverSettledTemplate,
  cashReceivedTemplate,
  chargeReminderTemplate,
  chargesIssuedTemplate,
  orderCopyTemplate,
  orderLinkTemplate,
  orderReminderTemplate,
} from './emails/templates'
import { ORDER_LINK_TTL_MS } from './lib/orders'
import notificationTypes from './notifications'
import { PAYMENTS_CHARGE_SERVICE, createChargeService } from './services/charge-service'
import { PAYMENTS_DATA_EXPORT_CONTRIBUTOR, createDataExportContribution } from './services/data-export-contribution'
import { PAYMENTS_DEPARTURE_CONTRIBUTOR, departureContribution } from './services/departure-contribution'
import { PAYMENTS_ORDER_LINKS } from './services/order-links'
import { PAYMENTS_KIT_ORDERS, createKitOrders } from './services/kit-orders'
import { PAYMENTS_EXTERNAL_COLLECTIONS, createExternalCollections } from './services/external-collections'
import { PAYMENTS_CHARGES_OF_GROUPS, createChargesOfGroups } from './services/charges-of-groups'
import { PAYMENTS_PAID_ON_TIME, createPaidOnTime } from './services/paid-on-time'
import { PAYMENTS_PUBLIC_PRICES, createPublicPrices } from './services/public-prices'
import { PAYMENTS_COURSE_QUOTE, createCourseQuote } from './services/course-quote'
import { PAYMENTS_SEASON_CONTRIBUTOR, seasonContribution } from './services/season-rollover'
import { paymentsUsageContributor } from './services/usage-contributor'
import { paymentsMilestonesContributor } from './services/milestones-contributor'
import { createPaymentsStartStepsContributor } from './services/start-steps-contributor'
import { TEST_GATEWAY_PROVIDER, readTestGatewaySessionId, testGatewayAdapter } from './services/test-gateway'
import { INVARIANTS_JOB_KEY, PAYMENTS_CLUB_JOBS } from './lib/club-jobs'
import { reportInvariantsSweep } from './services/invariants'
import { PAYMENTS_CLUB_TABLES } from './lib/club-tables'
import { paymentsPilotSeedContributor } from './services/pilot-seed-contributor'
import { PAYMENTS_ALL_CLUBS_CONTRIBUTOR, createPaymentsAllClubsContributor } from './services/all-clubs-contribution'

/**
 * The online checkout's gateway provider (DD-42): the club's Stripe account, or — only in the ephemeral integration
 * runner (`OM_INTEGRATION_TEST=true`) — the gateway test adapter (#110).
 */
export function checkoutProviderKey(): string {
  return process.env.OM_INTEGRATION_TEST === 'true' ? TEST_GATEWAY_PROVIDER : 'stripe'
}

/**
 * `payments.publicPrices` (club spec DD-28; payments spec REQ-026; #112): the prices block of a section's public page —
 * each public group's fee and the sibling discount — which `club_core` reads with `hasRegistration`
 * (`club_core/services/public-blocks.ts`). With `payments` disabled the token is absent and the page has no prices.
 *
 * The e-mail template `payments.cash_received` (P-31; REQ-031, #114) is registered for every request and job
 * container, so the dispatch worker finds it. It goes out by e-mail only (the recipient's channel), so it declares no
 * in-app notification type.
 *
 * `payments.orderLinks` (REQ-032, #116; foundation P-10): the token-link service of `payments_order_links`
 * (`until_expiry`, at most 120 days, a link ends with the orders deadline) — the single DD-35 lookup of that table.
 * The order copy and the personal link e-mails (`payments.order_copy`, `payments.order_link`) are registered with the
 * other templates, and so is the coach's overdue reminder (`payments.charge_reminder`, REQ-033, #117).
 *
 * The in-app type `payments.charge_overdue` of the daily overdue reminder (DD-C09, #301) is registered here as well
 * as through `notifications.ts`, because the dispatch worker's runtime does not load the platform registry
 * (lesson `notification-type-registry-in-worker-runtime`).
 *
 * `payments.chargeService` (payments parity spec REQ-C01, DD-C01, #291): the rental charge service `facilities`
 * resolves with `hasRegistration` (facilities DD-19). It is stateless: every call writes through the caller's `em`.
 */
const orderLinks = createTokenLinkService(OrderLink, {
  use: 'until_expiry',
  ttlMs: ORDER_LINK_TTL_MS,
  dedicatedTable: true,
})
const chargeService = createChargeService()

export function register(container: AppContainer) {
  // The module's per-club jobs, run by the foundation's club job sweep (many-clubs spec DD-M04, #629).
  // `payments:verify-invariants` reports once per sweep run, with the count of failing clubs (#852).
  declareClubJobs(
    PAYMENTS_CLUB_JOBS.map((job) =>
      job.key === INVARIANTS_JOB_KEY
        ? {
            ...job,
            afterSweep: async (outcome) => {
              await reportInvariantsSweep(outcome)
            },
          }
        : job,
    ),
  )
  registerClubDataContributor(container, 'payments', PAYMENTS_CLUB_TABLES)
  // `club_core.pilotSeed.payments` (pilot club seed spec PL-D04, #968): fees, the two months of charges, payments.
  registerPilotSeedContributor(container, paymentsPilotSeedContributor)
  registerNotificationTypes(notificationTypes)
  registerEmailTemplate(container, cashReceivedTemplate)
  registerEmailTemplate(container, orderReminderTemplate)
  registerEmailTemplate(container, orderCopyTemplate)
  registerEmailTemplate(container, orderLinkTemplate)
  registerEmailTemplate(container, chargeReminderTemplate)
  // The month's charges issued (#2139): one notice per payer of a month's generation, e-mail and in the app.
  registerEmailTemplate(container, chargesIssuedTemplate)
  // The two-sided cash handover's notices (D-042, REQ-033a, #791): in the app and by e-mail.
  registerEmailTemplate(container, cashHandoverSentTemplate)
  registerEmailTemplate(container, cashHandoverConfirmedTemplate)
  registerEmailTemplate(container, cashHandoverRejectedTemplate)
  registerEmailTemplate(container, cashHandoverSettledTemplate)
  // The reminder of a handover pending for more than three days (#2053).
  registerEmailTemplate(container, cashHandoverReminderTemplate)
  // The settlement of a child leaving mid-course (course fees spec phase 4, #1492): to the treasurers.
  registerEmailTemplate(container, courseLeaveProposedTemplate)
  container.register({
    [PAYMENTS_ORDER_LINKS]: asValue(orderLinks),
    [PAYMENTS_ALL_CLUBS_CONTRIBUTOR]: asValue(createPaymentsAllClubsContributor()),
    [PAYMENTS_CHARGE_SERVICE]: asValue(chargeService),
    // `groups.season.payments` (people life-cycle spec REQ-L08, #311): the season contributor `groups` reads with
    // `hasRegistration` — the fees of the rolled-over groups end and may be copied. Stateless: the caller's transaction.
    [PAYMENTS_SEASON_CONTRIBUTOR]: asValue(seasonContribution),
    // `people.departure.payments` (people life-cycle spec REQ-L04, #307): the departure contributor `people` reads with
    // `hasRegistration` — cash a leaving person holds blocks the departure, open charges warn; `retentionHoldUntil`
    // for the erasure (phase L6). Stateless: the caller's EntityManager.
    [PAYMENTS_DEPARTURE_CONTRIBUTOR]: asValue(departureContribution),
    // `people.dataExport.payments` (person data export spec DD-X01, #527): the data export contributor `people` reads
    // with `hasRegistration` — charges, payments, checkouts, payer codes, orders, matched transfers and order links of
    // the subject, other persons redacted, staff actions counted. Read only, in the caller's EntityManager; the other
    // persons' names through `people.personDirectory`.
    [PAYMENTS_DATA_EXPORT_CONTRIBUTOR]: asFunction(() => createDataExportContribution(container)).scoped(),
    [PAYMENTS_PUBLIC_PRICES]: asFunction(() => createPublicPrices(container)).scoped(),
    // `payments.courseQuote` (course fees spec, phase 2, #1490): what a child accepted into a group on a start day will
    // be charged by the group's course fee, which `enrolment`'s accept sheet reads with `hasRegistration`. Read only,
    // in the caller's scope.
    [PAYMENTS_COURSE_QUOTE]: asFunction(() => createCourseQuote(container)).scoped(),
    // `payments.paidOnTime` (E27-S03, #820): the "Paid on time" indicator of the pilot report, which `activities`
    // reads with `hasRegistration`; without `payments` the report hides it. Read only, counts per section.
    [PAYMENTS_PAID_ON_TIME]: asFunction(() => createPaidOnTime(container)).scoped(),
    // `payments.kitOrders` (#1647): the generic read of a kit campaign's hand-over-ready orders, resolved as optional by
    // any module that helps hand kit out; it writes nothing, the hand-over stays `payments.orders.hand_over`.
    [PAYMENTS_KIT_ORDERS]: asFunction(() => createKitOrders(container)).scoped(),
    // `payments.externalCollections` (#1860, D-067 PC-5): the generic write of a payment on one charge for an external
    // collector a module names (type, id, the label the receipt prints, origin), with the rules of "Accept cash" for
    // one charge under the charge's row lock, the club's `KP` numbering for cash and `payments.payment.recorded`. The
    // calling module authorizes its caller and passes its trusted scope; inert without a consumer.
    [PAYMENTS_EXTERNAL_COLLECTIONS]: asFunction(() => createExternalCollections(container)).scoped(),
    // `payments.chargesOfGroups` (#1860, D-067 PC-6): the generic read of the open and paid fee charges of a set of
    // groups for a period of due dates — child's name, fee name, amount due, status, and the settling payment's day,
    // method and collector type — without discounts or payer contact data. Read only, in the caller's trusted scope.
    [PAYMENTS_CHARGES_OF_GROUPS]: asFunction(() => createChargesOfGroups(container)).scoped(),
    // `clubUsageCounts.payments` (operator usage statistics spec DD-US02; #1396): the charges issued and payments
    // recorded on a club day, which `pilot_register`'s daily club job reads with `hasRegistration`. Integers only;
    // stateless, in the caller's `em`.
    [clubUsageCountsToken('payments')]: asValue(paymentsUsageContributor),
    // `clubMilestones.payments` (#1950): the creation time of the club's first payment, for a consumer that reads it
    // with `hasRegistration`. The instant only (no amount, no payer); stateless, in the caller's `em`.
    [clubMilestonesToken('payments')]: asValue(paymentsMilestonesContributor),
    // `clubStartSteps.payments` (club start checklist spec DD-CS02, DD-CS04; #1845): the optional fees and online
    // payment steps of the "Start of the club" widget, which `club_core`'s start checklist reads with
    // `hasRegistration`. Booleans only, in the caller's `em`; the keys through `readStripeKeys`.
    [clubStartStepsToken('payments')]: asFunction(() => createPaymentsStartStepsContributor(container)).scoped(),
  })
  // The gateway registries live on `globalThis`, so registering again for every container replaces the same entry.
  if (checkoutProviderKey() !== TEST_GATEWAY_PROVIDER) return
  registerGatewayAdapter(testGatewayAdapter)
  registerWebhookHandler(TEST_GATEWAY_PROVIDER, (input) => testGatewayAdapter.verifyWebhook(input), {
    readSessionIdHint: readTestGatewaySessionId,
  })
}
