import { ArrayType, OptionalProps } from '@mikro-orm/core'
import { Entity, Index, PrimaryKey, Property, Unique } from '@mikro-orm/decorators/legacy'
import {
  ScopedEntityBase,
  decorateScopedEntityBase,
  validFromColumn,
  validToColumn,
  tokenLinkColumns,
  type ScopedEntityOptionalProps,
} from '@vereino/db'
import type {
  ChargeSourceType,
  ChargeStatus,
  CoachFeeAccess,
  DiscountConditions,
  DiscountKind,
  CourseInstalment,
  FeePeriod,
  LateJoinRule,
} from '../lib/payments-rules'
import type { PaymentMethod } from '../lib/charge-ledger'
import type { CheckoutStatus } from '../lib/checkout-rules'
import type { CampaignStatus, OrderStatus, ProductKind } from '../lib/order-campaigns'
import type { BankFormat, ColumnProfile } from '@vereino/core'
import type { CashHandoverStatus } from '../lib/cash-handovers'
import type { BankSkipReason, BankTransactionStatus, MatchReason } from '../lib/bank-matching'
import type { CourseLeaveRule, CourseLeaveStatus } from '../lib/course-leave'

decorateScopedEntityBase({ PrimaryKey, Property })

/** The kind of a charge generation run (course fees spec DD-CF08, #1489). */
export type ChargeGenerationKind = 'period' | 'course'

/**
 * A fee schedule (payments spec *Data Models* → `payments_fees`, REQ-011, REQ-018; B-20): a name, an amount in grosz,
 * a period, exactly one target — a `groups` group or an `activities` activity (scalar ids, no cross-module relation) —
 * the payment day 1–28 and a validity. Changing the amount does not change charges already issued.
 */
@Entity({ tableName: 'payments_fees' })
@Index({ name: 'payments_fees_org_group_idx', properties: ['organizationId', 'groupId'] })
@Index({ name: 'payments_fees_org_activity_idx', properties: ['organizationId', 'activityId'] })
@Index({ name: 'payments_fees_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class Fee extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'groupId'
    | 'activityId'
    | 'validTo'
    | 'sessionCount'
    | 'dueOn'
    | 'lateJoinRule'
    | 'instalments'

  @Property({ name: 'name', type: 'text' })
  name!: string

  /** Grosz (minor units of PLN). */
  @Property({ name: 'amount', type: 'int' })
  amount!: number

  @Property({ name: 'period', type: 'text' })
  period!: FeePeriod

  @Property({ name: 'group_id', type: 'uuid', nullable: true })
  groupId?: string | null

  @Property({ name: 'activity_id', type: 'uuid', nullable: true })
  activityId?: string | null

  /** The payment day of the month, 1–28. */
  @Property({ name: 'due_day', type: 'int' })
  dueDay!: number

  @Property(validFromColumn())
  validFrom!: string

  @Property(validToColumn())
  validTo?: string | null

  /** A `course` fee's number of sessions, 1–200 (course fees spec DD-CF01, #1489); null for other periods. */
  @Property({ name: 'session_count', type: 'int', nullable: true })
  sessionCount?: number | null

  /** A `course` fee's due date of its single payment, on or before the term end (`valid_to`); null otherwise. */
  @Property({ name: 'due_on', type: 'date', nullable: true })
  dueOn?: string | null

  /** A `course` fee's rule for late joiners (`pro_rata_sessions` or `full`); null for other periods. */
  @Property({ name: 'late_join_rule', type: 'text', nullable: true })
  lateJoinRule?: LateJoinRule | null

  /**
   * A `course` fee's instalments `[{ dueOn, amount }]`, 2–12 adding up to the price (course fees spec REQ-CF08,
   * #1491); with them `due_on` is null. Null for a single payment and for other periods.
   */
  @Property({ name: 'instalments', type: 'json', nullable: true })
  instalments?: CourseInstalment[] | null
}

/**
 * A discount rule (payments spec *Data Models* → `payments_discount_rules`; R12, Q-006): `sibling` (a percent, the
 * full-rate child and the fee periods in `conditions`) or `custom` (a percent or an amount for the persons named in
 * `conditions`). When several rules match a charge, the most favorable one is stored on it.
 */
@Entity({ tableName: 'payments_discount_rules' })
@Index({ name: 'payments_discount_rules_org_kind_idx', properties: ['organizationId', 'kind'] })
@Index({ name: 'payments_discount_rules_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class DiscountRule extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'percent' | 'amount' | 'validTo'

  @Property({ name: 'name', type: 'text' })
  name!: string

  @Property({ name: 'kind', type: 'text' })
  kind!: DiscountKind

  /** Whole percent 1–100; exactly one of `percent` and `amount`. */
  @Property({ name: 'percent', type: 'int', nullable: true })
  percent?: number | null

  /** Grosz. */
  @Property({ name: 'amount', type: 'int', nullable: true })
  amount?: number | null

  @Property({ name: 'conditions', type: 'json' })
  conditions!: DiscountConditions

  @Property(validFromColumn())
  validFrom!: string

  @Property(validToColumn())
  validTo?: string | null
}

/**
 * A charge — an amount to be paid (payments spec *Data Models* → `payments_charges`). Phase 4 step 2 creates `fee`
 * charges through the period generator: the debtor `person_id`, the payer (`payer_person_id`, or `payer_missing`), the
 * `period_label` (`YYYY-MM`, or `one_off`), the amount and the discount with the rule that granted it. The partial
 * unique index keeps one live charge per fee, person and period label, so a repeated generation creates nothing; a
 * cancelled charge leaves the index, so an undone generation can run again. `generation_id` names the run that created
 * the charge (its undo cancels the run's charges that are still open).
 */
@Entity({ tableName: 'payments_charges' })
@Index({ name: 'payments_charges_org_period_idx', properties: ['organizationId', 'periodLabel'] })
@Index({ name: 'payments_charges_org_person_idx', properties: ['organizationId', 'personId'] })
@Index({ name: 'payments_charges_org_payer_idx', properties: ['organizationId', 'payerPersonId'] })
@Index({ name: 'payments_charges_org_status_due_idx', properties: ['organizationId', 'status', 'dueDate'] })
@Index({ name: 'payments_charges_org_generation_idx', properties: ['organizationId', 'generationId'] })
@Index({ name: 'payments_charges_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
// Migration A2 (payments parity spec, #291): the lookup of `payments.chargeService` by source, and one live rental
// charge per rental. Both are built `CONCURRENTLY` by a hand-split, non-transactional migration.
@Index({
  name: 'payments_charges_org_source_idx',
  properties: ['organizationId', 'sourceType', 'sourceId'],
})
@Index({
  name: 'payments_charges_org_rental_unique',
  expression:
    'create unique index "payments_charges_org_rental_unique" on "payments_charges" ("organization_id", "source_id") where source_type = \'rental\' and status <> \'cancelled\' and deleted_at is null',
})
@Index({
  name: 'payments_charges_org_fee_person_period_unique',
  expression:
    'create unique index "payments_charges_org_fee_person_period_unique" on "payments_charges" ("organization_id", "source_id", "person_id", "period_label") where source_type = \'fee\' and status <> \'cancelled\' and deleted_at is null',
})
export class Charge extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'sourceId'
    | 'personId'
    | 'payerPersonId'
    | 'payerMissing'
    | 'periodLabel'
    | 'discountAmount'
    | 'discountRuleId'
    | 'payee'
    | 'status'
    | 'generationId'
    | 'cancelledAt'
    | 'cancelReason'
    | 'payerInstitutionId'
    | 'payeeInstitutionId'
    | 'payerLabel'
    | 'lastRemindedAt'
    | 'reminderCount'
    | 'courseBasis'

  @Property({ name: 'source_type', type: 'text' })
  sourceType!: ChargeSourceType

  /** The fee for `fee` charges. */
  @Property({ name: 'source_id', type: 'uuid', nullable: true })
  sourceId?: string | null

  /** The debtor (a `people` person). */
  @Property({ name: 'person_id', type: 'uuid', nullable: true })
  personId?: string | null

  @Property({ name: 'payer_person_id', type: 'uuid', nullable: true })
  payerPersonId?: string | null

  @Property({ name: 'payer_missing', type: 'boolean', default: false })
  payerMissing: boolean = false

  /** The renter institution paying a `rental` charge (a `club_core` institution id, never a relation; #291). */
  @Property({ name: 'payer_institution_id', type: 'uuid', nullable: true })
  payerInstitutionId?: string | null

  /** The institution receiving a `rental` charge (`payee = owner_institution`); null reads "the facility owner". */
  @Property({ name: 'payee_institution_id', type: 'uuid', nullable: true })
  payeeInstitutionId?: string | null

  /** The typed-in name of an unregistered renter paying a `rental` charge; encrypted, at most 200 characters. */
  @Property({ name: 'payer_label', type: 'text', nullable: true })
  payerLabel?: string | null

  /** `YYYY-MM` for monthly and per-session fees, `one_off` for one-off fees. */
  @Property({ name: 'period_label', type: 'text', nullable: true })
  periodLabel?: string | null

  @Property({ name: 'description', type: 'text' })
  description!: string

  /** Grosz, before the discount. */
  @Property({ name: 'amount', type: 'int' })
  amount!: number

  /** Grosz; the amount due is `amount − discount_amount`. */
  @Property({ name: 'discount_amount', type: 'int', default: 0 })
  discountAmount: number = 0

  @Property({ name: 'discount_rule_id', type: 'uuid', nullable: true })
  discountRuleId?: string | null

  @Property({ name: 'due_date', type: 'date' })
  dueDate!: string

  @Property({ name: 'payee', type: 'text', default: 'club' })
  payee: 'club' | 'owner_institution' = 'club'

  @Property({ name: 'status', type: 'text', default: 'open' })
  status: ChargeStatus = 'open'

  @Property({ name: 'generation_id', type: 'uuid', nullable: true })
  generationId?: string | null

  @Property({ name: 'cancelled_at', type: Date, nullable: true })
  cancelledAt?: Date | null

  @Property({ name: 'cancel_reason', type: 'text', nullable: true })
  cancelReason?: string | null

  /** When the payer was last reminded of this overdue charge; written only by `payments.charges.remind_overdue` (#301). */
  @Property({ name: 'last_reminded_at', type: Date, nullable: true })
  lastRemindedAt?: Date | null

  /** How many overdue reminders went out for this charge: 0–4 (payments parity spec DD-C09; #301). */
  @Property({ name: 'reminder_count', type: 'int', default: 0 })
  reminderCount: number = 0

  /**
   * The session basis of a course charge (course fees spec, #1489): the sessions in the term, or those left for a late
   * joiner; read by the leave settlement. Null for every other charge.
   */
  @Property({ name: 'course_basis', type: 'int', nullable: true })
  courseBasis?: number | null
}

/**
 * A payment of a charge (payments spec *Data Models* → `payments_payments`; REQ-012, TEST-020; issue #109): an
 * immutable credit in grosz with its method, the day the money arrived and the title or receipt. A correction is a
 * reversing entry — a negative payment of the same charge that names the original in `reverses_payment_id` (one
 * reversal per payment, partial unique index; an online payment may have several refunds, each with its provider
 * refund id, #110); nothing is edited or deleted. `recorded_by_*` is who received it (B-22). Cash accepted with
 * "Accept cash" (REQ-031, #114) also carries who collected it and its `KP/YYYY/MM/NNN` receipt number; one acceptance
 * spread over several charges is one receipt, so its payments share the number.
 */
@Entity({ tableName: 'payments_payments' })
@Index({ name: 'payments_payments_org_charge_idx', properties: ['organizationId', 'chargeId'] })
@Index({ name: 'payments_payments_org_method_idx', properties: ['organizationId', 'method'] })
@Index({ name: 'payments_payments_org_receipt_idx', properties: ['organizationId', 'receiptNumber'] })
@Index({ name: 'payments_payments_org_collector_idx', properties: ['organizationId', 'collectedByPersonId', 'paidOn'] })
@Index({ name: 'payments_payments_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({ name: 'payments_payments_org_bank_transaction_idx', properties: ['organizationId', 'bankTransactionId'] })
@Index({ name: 'payments_payments_org_cash_handover_idx', properties: ['organizationId', 'cashHandoverId'] })
@Index({
  name: 'payments_payments_org_external_collector_idx',
  properties: ['organizationId', 'collectorType', 'collectorId', 'paidOn'],
})
@Index({
  name: 'payments_payments_org_pending_cash_handover_idx',
  properties: ['organizationId', 'pendingCashHandoverId'],
})
@Index({
  name: 'payments_payments_reverses_unique',
  expression:
    'create unique index "payments_payments_reverses_unique" on "payments_payments" ("reverses_payment_id") where reverses_payment_id is not null and gateway_refund_id is null and deleted_at is null',
})
@Index({
  name: 'payments_payments_gateway_charge_unique',
  expression:
    'create unique index "payments_payments_gateway_charge_unique" on "payments_payments" ("gateway_transaction_id", "charge_id", "is_overpayment") where gateway_transaction_id is not null and reverses_payment_id is null and deleted_at is null',
})
@Index({
  name: 'payments_payments_gateway_refund_unique',
  expression:
    'create unique index "payments_payments_gateway_refund_unique" on "payments_payments" ("gateway_refund_id") where gateway_refund_id is not null and deleted_at is null',
})
export class Payment extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'reference'
    | 'recordedByPersonId'
    | 'recordedByUserId'
    | 'reversesPaymentId'
    | 'gatewayTransactionId'
    | 'gatewayRefundId'
    | 'isOverpayment'
    | 'collectedByPersonId'
    | 'receiptNumber'
    | 'bankTransactionId'
    | 'cashHandoverId'
    | 'pendingCashHandoverId'
    | 'collectorType'
    | 'collectorId'
    | 'collectorLabel'
    | 'origin'

  @Property({ name: 'charge_id', type: 'uuid' })
  chargeId!: string

  /** Grosz; negative for a reversing entry. */
  @Property({ name: 'amount', type: 'int' })
  amount!: number

  @Property({ name: 'method', type: 'text' })
  method!: PaymentMethod

  /** The day the money arrived, in the club's calendar. */
  @Property({ name: 'paid_on', type: 'date' })
  paidOn!: string

  /** The transfer title or the receipt; for a reversing entry, its reason. Encrypted at rest. */
  @Property({ name: 'reference', type: 'text', nullable: true })
  reference?: string | null

  @Property({ name: 'recorded_by_person_id', type: 'uuid', nullable: true })
  recordedByPersonId?: string | null

  @Property({ name: 'recorded_by_user_id', type: 'uuid', nullable: true })
  recordedByUserId?: string | null

  @Property({ name: 'reverses_payment_id', type: 'uuid', nullable: true })
  reversesPaymentId?: string | null

  /**
   * The `payment_gateways` transaction of an `online` payment (DD-42; #110). Unique with the charge and the
   * overpayment flag, so a repeated capture event or a second fulfilment books nothing again.
   */
  @Property({ name: 'gateway_transaction_id', type: 'uuid', nullable: true })
  gatewayTransactionId?: string | null

  /** The provider's refund id of an online refund (a reversing entry; S10.4). */
  @Property({ name: 'gateway_refund_id', type: 'text', nullable: true })
  gatewayRefundId?: string | null

  /**
   * An online share whose charge was no longer open at fulfilment (paid or cancelled meanwhile): money received and
   * flagged "to refund" (Q-049). It is not a payment of the charge, so it never counts towards what was paid on it.
   */
  @Property({ name: 'is_overpayment', type: 'boolean', default: false })
  isOverpayment: boolean = false

  /**
   * The person who took the cash in hand ("Accept cash", #114); held by them until a handover (E07-S11, #118). Null
   * when the cash went straight to the club: accepted by someone who settles cash (`payments.cash.settle`).
   */
  @Property({ name: 'collected_by_person_id', type: 'uuid', nullable: true })
  collectedByPersonId?: string | null

  /** `KP/YYYY/MM/NNN`, sequential within the club and month; shared by the payments of one acceptance. */
  @Property({ name: 'receipt_number', type: 'text', nullable: true })
  receiptNumber?: string | null

  /**
   * The statement transfer a `transfer` payment records (#113). Its undo writes reversing entries that name the same
   * transfer, so the transfer's live payments are those not reversed.
   */
  @Property({ name: 'bank_transaction_id', type: 'uuid', nullable: true })
  bankTransactionId?: string | null

  /**
   * The handover (`payments_cash_handovers`, E07-S11, #118) in which the collector gave this cash payment to the club:
   * set once, never cleared. A collected cash payment without it is still held by its collector.
   */
  @Property({ name: 'cash_handover_id', type: 'uuid', nullable: true })
  cashHandoverId?: string | null

  /**
   * The pending handover the collector sent with this payment (D-042, DD-31a, #791): set when the handover is sent,
   * cleared when it is withdrawn or rejected, and replaced by `cash_handover_id` when it is confirmed. One payment is
   * in at most one pending handover; the payment stays held by its collector until the confirmation.
   */
  @Property({ name: 'pending_cash_handover_id', type: 'uuid', nullable: true })
  pendingCashHandoverId?: string | null

  /**
   * The external collector a module named when it recorded this payment through `payments.externalCollections`
   * (#1860, D-067 PC-5): a type the module owns (e.g. `<module>.<kind>`) and the collector's id in that module. Null
   * for every payment the core records itself. A reversing entry copies them from the payment it reverses.
   */
  @Property({ name: 'collector_type', type: 'text', nullable: true })
  collectorType?: string | null

  @Property({ name: 'collector_id', type: 'uuid', nullable: true })
  collectorId?: string | null

  /** The collector's name as the receipt prints it ("collected by …"); encrypted at rest (#1860). */
  @Property({ name: 'collector_label', type: 'text', nullable: true })
  collectorLabel?: string | null

  /** Where the calling module recorded the payment (its own screen or flow key); with the collector only (#1860). */
  @Property({ name: 'origin', type: 'text', nullable: true })
  origin?: string | null
}

/**
 * A cash handover (payments spec *Data Models* → `payments_cash_handovers`; REQ-033, TEST-046; issue #118, B-33): the
 * club (the administrator, until the treasurer role of #245) received from one collector the cash of the listed
 * payments. `RG/YYYY/MM/NNN`, sequential within the club and the month it was accepted in, under the club's advisory
 * lock. Never edited: a payment reversed later keeps its handover, and the handover keeps its amount.
 */
@Entity({ tableName: 'payments_cash_handovers' })
@Unique({ name: 'payments_cash_handovers_org_number_unique', properties: ['organizationId', 'number'] })
@Index({
  name: 'payments_cash_handovers_org_collector_idx',
  properties: ['organizationId', 'collectorPersonId', 'createdAt'],
})
@Index({ name: 'payments_cash_handovers_org_created_idx', properties: ['organizationId', 'createdAt'] })
@Index({ name: 'payments_cash_handovers_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({ name: 'payments_cash_handovers_org_status_sent_idx', properties: ['organizationId', 'status', 'sentAt'] })
export class CashHandover extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'receivedByPersonId'
    | 'receivedByUserId'
    | 'status'
    | 'startedByPersonId'
    | 'startedByUserId'
    | 'sentAt'
    | 'decidedAt'
    | 'decidedByPersonId'
    | 'decidedByUserId'
    | 'rejectionReason'

  /** `RG/YYYY/MM/NNN`. */
  @Property({ name: 'number', type: 'text' })
  number!: string

  @Property({ name: 'collector_person_id', type: 'uuid' })
  collectorPersonId!: string

  @Property({ name: 'received_by_person_id', type: 'uuid', nullable: true })
  receivedByPersonId?: string | null

  @Property({ name: 'received_by_user_id', type: 'uuid', nullable: true })
  receivedByUserId?: string | null

  /** Grosz: the sum of the handed-over payments. */
  @Property({ name: 'amount', type: 'int' })
  amount!: number

  @Property({ name: 'payment_ids', type: 'text[]', columnType: 'uuid[]' })
  paymentIds!: string[]

  /**
   * `pending` (sent by the collector, waiting for the treasurer or administrator), `confirmed` (the club holds the
   * cash), `rejected` (with a reason; the payments went back to the collector) or `withdrawn` by the collector (D-042,
   * DD-31a, #791). The one-sided fallback and every handover before D-042 are `confirmed`.
   */
  @Property({ name: 'status', type: 'text', default: 'confirmed' })
  status: CashHandoverStatus = 'confirmed'

  /** The collector who sent the handover; null when the club settled the cash without the collector's step. */
  @Property({ name: 'started_by_person_id', type: 'uuid', nullable: true })
  startedByPersonId?: string | null

  @Property({ name: 'started_by_user_id', type: 'uuid', nullable: true })
  startedByUserId?: string | null

  @Property({ name: 'sent_at', type: Date, nullable: true })
  sentAt?: Date | null

  /** When it was confirmed, rejected or withdrawn (a fallback handover: when it was accepted). */
  @Property({ name: 'decided_at', type: Date, nullable: true })
  decidedAt?: Date | null

  /** Who confirmed, rejected or withdrew it. */
  @Property({ name: 'decided_by_person_id', type: 'uuid', nullable: true })
  decidedByPersonId?: string | null

  @Property({ name: 'decided_by_user_id', type: 'uuid', nullable: true })
  decidedByUserId?: string | null

  /** Why the treasurer or administrator rejected it (encrypted, `encryption.ts`). */
  @Property({ name: 'rejection_reason', type: 'text', nullable: true })
  rejectionReason?: string | null
}

/**
 * An online checkout (payments spec *Data Models* → `payments_checkouts`, DD-42; #110): the open charges the payer
 * selected, their amount, the `payer_pays` surcharge (R13), the key sent to the gateway and its transaction. Its id is
 * the gateway `paymentId`, so a gateway event finds it without trusting event metadata. Completed only by the
 * fulfilment — from `failed` or `expired` too, when the provider captured late. Since the payments parity spec
 * (DD-C07, #298) it holds `open` and `partially_paid` charges and stores each charge's share — what remained on it
 * when the checkout was created — in `charge_amounts`.
 */
@Entity({ tableName: 'payments_checkouts' })
@Unique({ name: 'payments_checkouts_idempotency_key_unique', properties: ['idempotencyKey'] })
@Unique({ name: 'payments_checkouts_gateway_transaction_unique', properties: ['gatewayTransactionId'] })
@Index({ name: 'payments_checkouts_org_status_created_idx', properties: ['organizationId', 'status', 'createdAt'] })
@Index({ name: 'payments_checkouts_org_payer_idx', properties: ['organizationId', 'payerPersonId'] })
@Index({ name: 'payments_checkouts_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class Checkout extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'chargeAmounts'
    | 'feeAmount'
    | 'gatewayTransactionId'
    | 'status'
    | 'amountMismatch'
    | 'lastCheckedAt'

  @Property({ name: 'payer_person_id', type: 'uuid' })
  payerPersonId!: string

  @Property({ name: 'charge_ids', type: 'text[]', columnType: 'uuid[]' })
  chargeIds!: string[]

  /** Grosz: what remained on the charges when the checkout was created (their amounts due before #298). */
  @Property({ name: 'amount', type: 'int' })
  amount!: number

  /**
   * Grosz: each charge's share, in the order of `charge_ids`, summing to `amount` (migration D, DD-C07). Null for a
   * checkout created before #298, whose fulfilment spreads by the amounts due.
   */
  @Property({
    name: 'charge_amounts',
    type: new ArrayType((value) => Number(value)),
    columnType: 'int[]',
    nullable: true,
  })
  chargeAmounts?: number[] | null

  /** Grosz: the `payer_pays` surcharge, a separate line (R13). */
  @Property({ name: 'fee_amount', type: 'int', default: 0 })
  feeAmount: number = 0

  @Property({ name: 'idempotency_key', type: 'text' })
  idempotencyKey!: string

  @Property({ name: 'gateway_transaction_id', type: 'uuid', nullable: true })
  gatewayTransactionId?: string | null

  @Property({ name: 'status', type: 'text', default: 'created' })
  status: CheckoutStatus = 'created'

  @Property({ name: 'amount_mismatch', type: 'boolean', default: false })
  amountMismatch: boolean = false

  @Property({ name: 'last_checked_at', type: Date, nullable: true })
  lastCheckedAt?: Date | null
}

/**
 * One period generation (`payments.charges.generate`; issue #108, the owner's undo default of 2026-11-05): the
 * period, the summary counts and, once undone, when. Its undo cancels the run's charges that are still open.
 */
@Entity({ tableName: 'payments_charge_generations' })
@Index({ name: 'payments_charge_generations_org_period_idx', properties: ['organizationId', 'period'] })
@Index({ name: 'payments_charge_generations_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class ChargeGeneration extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'undoneAt' | 'cancelledCount' | 'kind' | 'feeId'

  /** `YYYY-MM`; for a `course` run, the month of its issue day (display only). */
  @Property({ name: 'period', type: 'text' })
  period!: string

  /**
   * `period` (a month's generation) or `course` (one course fee's issue; course fees spec DD-CF08, #1489). Only
   * `period` runs count as the month's generation.
   */
  @Property({ name: 'kind', type: 'text', default: 'period' })
  kind: ChargeGenerationKind = 'period'

  /** The course fee of a `course` run; null for a month's generation. */
  @Property({ name: 'fee_id', type: 'uuid', nullable: true })
  feeId?: string | null

  @Property({ name: 'created_count', type: 'int' })
  createdCount!: number

  @Property({ name: 'skipped_count', type: 'int' })
  skippedCount!: number

  @Property({ name: 'payer_missing_count', type: 'int' })
  payerMissingCount!: number

  @Property({ name: 'undone_at', type: Date, nullable: true })
  undoneAt?: Date | null

  /** The charges the undo cancelled. */
  @Property({ name: 'cancelled_count', type: 'int', nullable: true })
  cancelledCount?: number | null
}

/**
 * The club's payment settings (payments spec *Data Models* → `payments_settings`): one row per club, created with the
 * defaults on the first change. `coach_fee_access` is the "Coaches and payments" setting (R07, DD-32, default
 * `collect`); `auto_book_bank_matches` waits for the statement import (REQ-030).
 */
@Entity({ tableName: 'payments_settings' })
@Unique({ name: 'payments_settings_organization_unique', properties: ['organizationId'] })
@Index({ name: 'payments_settings_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class PaymentsSettings extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'autoBookBankMatches'
    | 'coachFeeAccess'
    | 'autoGenerateCharges'
    | 'generationDay'
    | 'overdueReminders'
    | 'onlineMethods'
    | 'courseLeaveRule'

  @Property({ name: 'auto_book_bank_matches', type: 'boolean', default: true })
  autoBookBankMatches: boolean = true

  @Property({ name: 'coach_fee_access', type: 'text', default: 'collect' })
  coachFeeAccess: CoachFeeAccess = 'collect'

  /**
   * The online methods offered to payers (REQ-C14, migration C): a non-empty subset of `card`, `blik`, `p24`. The
   * column default `{card}` stays as migration C shipped it; `ensurePaymentsSettingsRow` writes
   * `DEFAULT_ONLINE_METHODS` into a new row explicitly (#2187), and nothing creates this entity through the ORM.
   */
  @Property({ name: 'online_methods', type: 'text[]', defaultRaw: "'{card}'" })
  onlineMethods: string[] = ['card']
  /** "Automatic charges and reminders" (B-20; payments parity spec DD-C08, #301): the daily job generates the month. */
  @Property({ name: 'auto_generate_charges', type: 'boolean', default: true })
  autoGenerateCharges: boolean = true

  /** The day of the month (1–28) from which the daily job generates the current month (DD-C08). */
  @Property({ name: 'generation_day', type: 'int', default: 1 })
  generationDay: number = 1

  /** Whether the daily job reminds payers of overdue charges (DD-C09). */
  @Property({ name: 'overdue_reminders', type: 'boolean', default: true })
  overdueReminders: boolean = true

  /**
   * "Leaving mid-course" (course fees spec DD-CF06, Q-CF07; #1492): `none` (default — every charge stays as issued) or
   * `unused_sessions` (each leaver gets a settlement proposal the treasurer confirms or waives).
   */
  @Property({ name: 'course_leave_rule', type: 'text', default: 'none' })
  courseLeaveRule: CourseLeaveRule = 'none'
}

/**
 * A leave settlement (course fees spec *Data Models* → `payments_course_leaves`, REQ-CF09, DD-CF05; #1492): a course
 * participant left the course's group inside the term, and Vereino proposes what the used sessions cost — the course
 * charges' amounts and payments, the sessions used against the charges' basis, the owed amount, the refund and the
 * open charges to cancel — for the treasurer to confirm (optionally with an edited refund and a reason) or waive. One
 * `proposed` row per course fee and person (partial unique index); a changed leave day or a restored membership marks
 * it `superseded`. Scalar ids only, no cross-module relation; the reason is free text about a person, encrypted.
 */
@Entity({ tableName: 'payments_course_leaves' })
@Index({ name: 'payments_course_leaves_org_fee_idx', properties: ['organizationId', 'feeId'] })
@Index({ name: 'payments_course_leaves_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({
  name: 'payments_course_leaves_org_fee_person_proposed_unique',
  expression:
    'create unique index "payments_course_leaves_org_fee_person_proposed_unique" on "payments_course_leaves" ("organization_id", "fee_id", "person_id") where status = \'proposed\' and deleted_at is null',
})
export class CourseLeave extends ScopedEntityBase {
  [OptionalProps]?:
    ScopedEntityOptionalProps | 'settlementChargeId' | 'status' | 'decisionReason' | 'decidedAt' | 'decidedByUserId'

  @Property({ name: 'fee_id', type: 'uuid' })
  feeId!: string

  @Property({ name: 'person_id', type: 'uuid' })
  personId!: string

  /** The `groups` membership whose end made the leave (the latest one ending in the term). */
  @Property({ name: 'membership_id', type: 'uuid' })
  membershipId!: string

  /** The membership's `valid_to`: the leave day. */
  @Property({ name: 'left_on', type: 'date' })
  leftOn!: string

  @Property({ name: 'used_sessions', type: 'int' })
  usedSessions!: number

  @Property({ name: 'basis_sessions', type: 'int' })
  basisSessions!: number

  /** Grosz, net of discounts. */
  @Property({ name: 'charged_amount', type: 'int' })
  chargedAmount!: number

  @Property({ name: 'paid_amount', type: 'int' })
  paidAmount!: number

  @Property({ name: 'owed_amount', type: 'int' })
  owedAmount!: number

  /** The refund proposed, or the one the treasurer confirmed (edited with a reason). */
  @Property({ name: 'refund_amount', type: 'int' })
  refundAmount!: number

  /** The `course-settlement` charge a confirmation issued when less was paid than is owed. */
  @Property({ name: 'settlement_charge_id', type: 'uuid', nullable: true })
  settlementChargeId?: string | null

  /** The open course charges the confirmation cancels. */
  @Property({ name: 'cancel_charge_ids', type: 'text[]', columnType: 'uuid[]' })
  cancelChargeIds!: string[]

  @Property({ name: 'status', type: 'text', default: 'proposed' })
  status: CourseLeaveStatus = 'proposed'

  /** Why the refund was edited or the settlement waived: at most 200 characters, encrypted (`encryption.ts`). */
  @Property({ name: 'decision_reason', type: 'text', nullable: true })
  decisionReason?: string | null

  @Property({ name: 'decided_at', type: Date, nullable: true })
  decidedAt?: Date | null

  @Property({ name: 'decided_by_user_id', type: 'uuid', nullable: true })
  decidedByUserId?: string | null
}

/**
 * An order campaign — the order form for kits (payments spec *Data Models* → `payments_order_campaigns`, REQ-032,
 * DD-30; issue #115, B-30…B-32): a name, the parent description, one section and its groups (scalar ids), the orders
 * deadline and the payment deadline (≥ the orders deadline), personalisation (print name and number), a notes
 * question and the supplier. Its stage changes only through `payments.order_campaigns.transition`; the form is
 * editable in `draft` and `open` only.
 */
@Entity({ tableName: 'payments_order_campaigns' })
@Index({ name: 'payments_order_campaigns_org_status_idx', properties: ['organizationId', 'status'] })
@Index({ name: 'payments_order_campaigns_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class OrderCampaign extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'description'
    | 'status'
    | 'askPrintName'
    | 'askPrintNumber'
    | 'notesLabel'
    | 'supplierName'
    | 'createdByPersonId'

  @Property({ name: 'name', type: 'text' })
  name!: string

  @Property({ name: 'description', type: 'text', nullable: true })
  description?: string | null

  @Property({ name: 'section_id', type: 'uuid' })
  sectionId!: string

  @Property({ name: 'group_ids', type: 'text[]', columnType: 'uuid[]' })
  groupIds!: string[]

  @Property({ name: 'closes_on', type: 'date' })
  closesOn!: string

  @Property({ name: 'payment_due_on', type: 'date' })
  paymentDueOn!: string

  @Property({ name: 'status', type: 'text', default: 'draft' })
  status: CampaignStatus = 'draft'

  @Property({ name: 'ask_print_name', type: 'boolean', default: false })
  askPrintName: boolean = false

  @Property({ name: 'ask_print_number', type: 'boolean', default: false })
  askPrintNumber: boolean = false

  /** The notes question shown to the guardian; null asks none. */
  @Property({ name: 'notes_label', type: 'text', nullable: true })
  notesLabel?: string | null

  @Property({ name: 'supplier_name', type: 'text', nullable: true })
  supplierName?: string | null

  @Property({ name: 'created_by_person_id', type: 'uuid', nullable: true })
  createdByPersonId?: string | null
}

/**
 * A product of a campaign (`payments_order_products`): a single product with children's and adult sizes and prices
 * (grosz; no sizes = a product without a size), or the one set of at least two single products at a set price.
 * Placed orders keep the price of their lines, so a later price change leaves them as they are; a product used in an
 * order cannot be removed (409 `order_product_in_use`).
 */
@Entity({ tableName: 'payments_order_products' })
@Index({ name: 'payments_order_products_campaign_sort_idx', properties: ['campaignId', 'sort'] })
@Index({ name: 'payments_order_products_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class OrderProduct extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'priceAdult' | 'requiredAnswer' | 'componentProductIds'

  @Property({ name: 'campaign_id', type: 'uuid' })
  campaignId!: string

  @Property({ name: 'name', type: 'text' })
  name!: string

  @Property({ name: 'kind', type: 'text' })
  kind!: ProductKind

  @Property({ name: 'component_product_ids', type: 'text[]', columnType: 'uuid[]' })
  componentProductIds: string[] = []

  @Property({ name: 'sizes_child', type: 'text[]' })
  sizesChild!: string[]

  @Property({ name: 'sizes_adult', type: 'text[]' })
  sizesAdult!: string[]

  /** Grosz; for a set, the set price. */
  @Property({ name: 'price_child', type: 'int' })
  priceChild!: number

  /** Grosz; required when the product has adult sizes. */
  @Property({ name: 'price_adult', type: 'int', nullable: true })
  priceAdult?: number | null

  /** The guardian must pick a size (or "not ordering"). */
  @Property({ name: 'required_answer', type: 'boolean', default: false })
  requiredAnswer: boolean = false

  @Property({ name: 'sort', type: 'int' })
  sort!: number
}

/**
 * An order of one child in a campaign (`payments_orders`): placed, changed or cancelled by a guardian — in the app or
 * from a personal link — until the orders deadline (#116); the administrator reads it for the KPIs, the Orders and No
 * order tabs and the supplier summary (#115). It owns an `order` charge (`charge_id`). One submitted order per child
 * and campaign (partial unique index).
 */
@Entity({ tableName: 'payments_orders' })
@Index({ name: 'payments_orders_org_campaign_idx', properties: ['organizationId', 'campaignId'] })
@Index({ name: 'payments_orders_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({
  name: 'payments_orders_campaign_participant_unique',
  expression:
    'create unique index "payments_orders_campaign_participant_unique" on "payments_orders" ("campaign_id", "participant_person_id") where status = \'submitted\' and deleted_at is null',
})
export class Order extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'contactEmail'
    | 'contactPhone'
    | 'printName'
    | 'printNumber'
    | 'notes'
    | 'status'
    | 'submittedVia'
    | 'handedOverAt'
    | 'handedOverByPersonId'

  @Property({ name: 'campaign_id', type: 'uuid' })
  campaignId!: string

  @Property({ name: 'participant_person_id', type: 'uuid' })
  participantPersonId!: string

  @Property({ name: 'ordered_by_person_id', type: 'uuid' })
  orderedByPersonId!: string

  /** Encrypted at rest. */
  @Property({ name: 'contact_email', type: 'text', nullable: true })
  contactEmail?: string | null

  /** Encrypted at rest. */
  @Property({ name: 'contact_phone', type: 'text', nullable: true })
  contactPhone?: string | null

  @Property({ name: 'print_name', type: 'text', nullable: true })
  printName?: string | null

  @Property({ name: 'print_number', type: 'int', nullable: true })
  printNumber?: number | null

  /** Encrypted at rest. */
  @Property({ name: 'notes', type: 'text', nullable: true })
  notes?: string | null

  @Property({ name: 'status', type: 'text', default: 'submitted' })
  status: OrderStatus = 'submitted'

  @Property({ name: 'charge_id', type: 'uuid' })
  chargeId!: string

  @Property({ name: 'submitted_via', type: 'text', default: 'app' })
  submittedVia: 'app' | 'email_link' = 'app'

  @Property({ name: 'handed_over_at', type: Date, nullable: true })
  handedOverAt?: Date | null

  @Property({ name: 'handed_over_by_person_id', type: 'uuid', nullable: true })
  handedOverByPersonId?: string | null
}

/**
 * A line of an order (`payments_order_lines`): the product, its size (or a set's sizes by product) and the unit price
 * recorded when the order was placed.
 */
@Entity({ tableName: 'payments_order_lines' })
@Index({ name: 'payments_order_lines_order_idx', properties: ['orderId'] })
@Index({ name: 'payments_order_lines_org_product_idx', properties: ['organizationId', 'productId'] })
@Index({ name: 'payments_order_lines_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class OrderLine extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'size' | 'componentSizes'

  @Property({ name: 'order_id', type: 'uuid' })
  orderId!: string

  @Property({ name: 'product_id', type: 'uuid' })
  productId!: string

  @Property({ name: 'size', type: 'text', nullable: true })
  size?: string | null

  @Property({ name: 'component_sizes', type: 'json', nullable: true })
  componentSizes?: Record<string, string> | null

  /** Grosz, recorded at order time. */
  @Property({ name: 'unit_price', type: 'int' })
  unitPrice!: number
}

/**
 * A payer's permanent code (payments spec *Data Models* → `payments_payer_refs`, *Domain Vocabulary* → Payer code;
 * REQ-030; issue #111): `GW-XXXX`, unique in the club, shown on `/club/payments` with the transfer instructions and
 * matched in transfer titles by the statement import (#113). Assigned on first use and never changed.
 */
@Entity({ tableName: 'payments_payer_refs' })
@Unique({ name: 'payments_payer_refs_org_person_unique', properties: ['organizationId', 'personId'] })
@Unique({ name: 'payments_payer_refs_org_code_unique', properties: ['organizationId', 'code'] })
@Index({ name: 'payments_payer_refs_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class PayerRef extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps

  @Property({ name: 'person_id', type: 'uuid' })
  personId!: string

  @Property({ name: 'code', type: 'text' })
  code!: string
}

/**
 * One imported bank statement (payments spec *Data Models* → `payments_bank_imports`; REQ-030, TEST-042; issue #113,
 * B-29): the file in the private `attachments` partition (read only with `payments.bank.import`), its format and the
 * CSV column mapping used, who imported it and what happened to its lines — recorded, to confirm, unmatched, skipped
 * (debits and transfers imported before). The counts are the import's summary; later decisions do not change them.
 */
@Entity({ tableName: 'payments_bank_imports' })
@Index({ name: 'payments_bank_imports_org_created_idx', properties: ['organizationId', 'createdAt'] })
@Index({ name: 'payments_bank_imports_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class BankImport extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'columnProfile' | 'importedByPersonId' | 'importedByUserId'

  @Property({ name: 'attachment_id', type: 'uuid' })
  attachmentId!: string

  @Property({ name: 'file_name', type: 'text' })
  fileName!: string

  @Property({ name: 'format', type: 'text' })
  format!: BankFormat

  @Property({ name: 'column_profile', type: 'json', nullable: true })
  columnProfile?: ColumnProfile | null

  @Property({ name: 'imported_by_person_id', type: 'uuid', nullable: true })
  importedByPersonId?: string | null

  @Property({ name: 'imported_by_user_id', type: 'uuid', nullable: true })
  importedByUserId?: string | null

  @Property({ name: 'total', type: 'int' })
  total!: number

  @Property({ name: 'booked', type: 'int' })
  booked!: number

  @Property({ name: 'suggested', type: 'int' })
  suggested!: number

  @Property({ name: 'unmatched', type: 'int' })
  unmatched!: number

  @Property({ name: 'skipped', type: 'int' })
  skipped!: number
}

/**
 * An incoming transfer of an imported statement (payments spec *Data Models* → `payments_bank_transactions`; REQ-030,
 * TEST-042; issue #113, B-29): the day, the amount in grosz, the sender, their account and the title (encrypted), the
 * fingerprint that keeps a re-import from storing it twice, the status, the payer it is matched to with the charges it
 * pays (`allocation`, oldest first) and why. Its status changes only through the `payments.bank_transactions.*`
 * commands; a recorded transfer's payments carry its id. Debits and duplicates are never stored.
 */
@Entity({ tableName: 'payments_bank_transactions' })
@Unique({ name: 'payments_bank_transactions_org_hash_unique', properties: ['organizationId', 'txHash'] })
@Index({ name: 'payments_bank_transactions_org_status_idx', properties: ['organizationId', 'status', 'bookedOn'] })
@Index({ name: 'payments_bank_transactions_org_import_idx', properties: ['organizationId', 'importId'] })
@Index({ name: 'payments_bank_transactions_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class BankTransaction extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'counterpartyName'
    | 'counterpartyAccount'
    | 'payerPersonId'
    | 'allocation'
    | 'autoBooked'
    | 'skipReason'
    | 'skipNote'
    | 'decidedByPersonId'
    | 'decidedByUserId'
    | 'decidedAt'

  @Property({ name: 'import_id', type: 'uuid' })
  importId!: string

  /** The line of the statement file. */
  @Property({ name: 'line', type: 'int' })
  line!: number

  @Property({ name: 'booked_on', type: 'date' })
  bookedOn!: string

  /** Grosz; always positive (debits are skipped). */
  @Property({ name: 'amount', type: 'int' })
  amount!: number

  /** Encrypted at rest. */
  @Property({ name: 'counterparty_name', type: 'text', nullable: true })
  counterpartyName?: string | null

  /** Encrypted at rest. */
  @Property({ name: 'counterparty_account', type: 'text', nullable: true })
  counterpartyAccount?: string | null

  /** Encrypted at rest. */
  @Property({ name: 'title', type: 'text' })
  title!: string

  @Property({ name: 'tx_hash', type: 'text' })
  txHash!: string

  @Property({ name: 'status', type: 'text' })
  status!: BankTransactionStatus

  @Property({ name: 'payer_person_id', type: 'uuid', nullable: true })
  payerPersonId?: string | null

  /** The charges the transfer pays, oldest first, in grosz. */
  @Property({ name: 'allocation', type: 'json' })
  allocation: { chargeId: string; amount: number }[] = []

  @Property({ name: 'match_reason', type: 'text' })
  matchReason!: MatchReason

  @Property({ name: 'auto_booked', type: 'boolean', default: false })
  autoBooked: boolean = false

  @Property({ name: 'skip_reason', type: 'text', nullable: true })
  skipReason?: BankSkipReason | null

  @Property({ name: 'skip_note', type: 'text', nullable: true })
  skipNote?: string | null

  @Property({ name: 'decided_by_person_id', type: 'uuid', nullable: true })
  decidedByPersonId?: string | null

  @Property({ name: 'decided_by_user_id', type: 'uuid', nullable: true })
  decidedByUserId?: string | null

  @Property({ name: 'decided_at', type: Date, nullable: true })
  decidedAt?: Date | null
}

const orderLinkColumns = tokenLinkColumns({ use: 'until_expiry' })

/**
 * A personal order link (payments spec *Data Models* → `payments_order_links`, REQ-032, DD-30; foundation P-10; issue
 * #116, M-19): the hash of the raw token (the raw token exists only in the e-mail), the guardian it was sent to and
 * the campaign. Usable until `expires_at` (the end of the orders deadline at the latest) any number of times; never
 * edited. Whom the link may order for is not stored: each use recomputes the guardian's current grants.
 */
@Entity({ tableName: 'payments_order_links' })
@Index({ name: 'payments_order_links_org_campaign_idx', properties: ['organizationId', 'campaignId'] })
@Index({ name: 'payments_order_links_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class OrderLink extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'usedCount' | 'lastUsedAt'

  @Property(orderLinkColumns.tokenHash)
  tokenHash!: string

  @Property(orderLinkColumns.expiresAt)
  expiresAt!: Date

  @Property(orderLinkColumns.usedCount)
  usedCount: number = 0

  @Property(orderLinkColumns.lastUsedAt)
  lastUsedAt?: Date | null

  @Property({ name: 'campaign_id', type: 'uuid' })
  campaignId!: string

  /** The guardian the link was sent to (`people_persons`). */
  @Property({ name: 'guardian_person_id', type: 'uuid' })
  guardianPersonId!: string
}
