// Request schemas of `payments` (phase 4 steps 2 and 3, issues #108 and #109), shared by routes (OpenAPI) and commands. Public schemas
// never accept tenant or organization ids (`.strict()` rejects them). The cross-field rules — exactly one target of a
// fee, the value of a discount and its conditions — are checked in the commands against the merged record, so they
// answer coded 422s (`lib/error-codes.ts`) on create and on update alike.
import { z } from 'zod'
import { calendarDateSchema, refineValidity, validityShape } from '@/modules/foundation'
import {
  CHARGE_SOURCE_TYPES,
  COACH_FEE_ACCESS,
  DISCOUNT_KINDS,
  FEE_PERIODS,
  FULL_RATE_CHILDREN,
  LATE_JOIN_RULES,
  MAX_AMOUNT,
  MAX_COURSE_SESSIONS,
  MAX_DUE_DAY,
  MAX_GENERATION_DAY,
  MIN_COURSE_SESSIONS,
  MIN_DUE_DAY,
  MIN_GENERATION_DAY,
  isBillingPeriod,
} from '../lib/payments-rules'
import {
  CHARGE_PERSPECTIVES,
  MANUAL_PAYMENT_METHODS,
  MAX_REASON_LENGTH,
  MAX_REFERENCE_LENGTH,
  PAYEES,
  PAYMENT_METHODS,
} from '../lib/charge-ledger'
import { COURSE_LEAVE_RULES, MAX_COURSE_LEAVE_REASON } from '../lib/course-leave'
import { CASH_ORIGINS, MAX_CASH_CHARGES } from '../lib/cash'
import {
  COLLECTOR_KEY_MAX,
  COLLECTOR_KEY_PATTERN,
  COLLECTOR_LABEL_MAX,
  EXTERNAL_COLLECTION_METHODS,
} from '../lib/external-collections'
import { CASH_HANDOVER_STATUSES, MAX_HANDOVER_PAYMENTS, MAX_REJECTION_REASON } from '../lib/cash-handovers'
import { BANK_FORMATS } from '../lib/bank-statement'
import { BANK_SKIP_REASONS, BANK_TRANSACTION_STATUSES, MAX_SKIP_NOTE_LENGTH } from '../lib/bank-matching'
import {
  CAMPAIGN_ACTIONS,
  CAMPAIGN_DESCRIPTION_MAX,
  CAMPAIGN_NAME_MAX,
  CAMPAIGN_NAME_MIN,
  CAMPAIGN_STATUSES,
  CAMPAIGN_TEXT_MAX,
  MAX_CAMPAIGN_GROUPS,
  MAX_CAMPAIGN_PRODUCTS,
  MAX_PRODUCT_SIZES,
  PRINT_NUMBER_MAX,
  PRINT_NUMBER_MIN,
  PRODUCT_KINDS,
  PRODUCT_NAME_MAX,
  SIZE_MAX,
} from '../lib/order-campaigns'
import { CONTACT_PHONE_MAX, ORDER_NOTES_MAX, PRINT_NAME_MAX } from '../lib/orders'
import { MAX_MANUAL_DESCRIPTION_LENGTH, MIN_MANUAL_DESCRIPTION_LENGTH } from '../lib/manual-charges'

const nameSchema = z.string().trim().min(1).max(200)
const amountSchema = z.number().int().min(1).max(MAX_AMOUNT).describe('Grosz (minor units of PLN)')
const dueDaySchema = z.number().int().min(MIN_DUE_DAY).max(MAX_DUE_DAY)

// The course fields of a fee (course fees spec REQ-CF01, #1489). Their cross-field rules (a group target, a term end,
// a due date on or before it) are checked in the command against the merged record: 422 `course_fee_invalid`.
const courseFeeShape = {
  // The range is checked by the command, so a 0 answers 422 `course_fee_invalid` at the field (TEST-CF05).
  sessionCount: z
    .number()
    .int()
    .nullable()
    .optional()
    .describe(`\`course\` only: the number of sessions, ${String(MIN_COURSE_SESSIONS)}–${String(MAX_COURSE_SESSIONS)}`),
  dueOn: calendarDateSchema.nullable().optional().describe('`course` only: the due date of the single payment'),
  lateJoinRule: z
    .enum(LATE_JOIN_RULES)
    .nullable()
    .optional()
    .describe('`course` only: `pro_rata_sessions` (default) or `full`'),
  // The count, the sum, the order and the term end are checked by the command: 422 `course_instalments_invalid`
  // (course fees spec REQ-CF08, #1491).
  instalments: z
    .array(z.object({ dueOn: calendarDateSchema, amount: z.number().int() }).strict())
    .max(50)
    .nullable()
    .optional()
    .describe(
      '`course` only: 2–12 instalments `{ dueOn, amount }` (grosz) adding up to `amount`, due dates increasing and on or before `validTo`; null for one payment (`dueOn`)',
    ),
}

const listQueryBase = {
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  sortDir: z.enum(['asc', 'desc']).optional(),
  ids: z.string().optional(),
  search: z.string().trim().min(1).max(200).optional(),
}

export const billingPeriodSchema = z.string().refine(isBillingPeriod, { error: 'Expected a YYYY-MM period' })

// --- Fees ---

export const feeCreateSchema = z
  .object({
    name: nameSchema,
    amount: amountSchema,
    period: z.enum(FEE_PERIODS),
    groupId: z.uuid().nullable().optional(),
    activityId: z.uuid().nullable().optional(),
    dueDay: dueDaySchema.describe('1–28; a `course` fee stores the day of its `dueOn` instead'),
    ...courseFeeShape,
    ...validityShape,
  })
  .strict()
  .superRefine(refineValidity)

export const feeUpdateSchema = z
  .object({
    id: z.uuid(),
    name: nameSchema.optional(),
    amount: amountSchema.optional(),
    period: z.enum(FEE_PERIODS).optional(),
    groupId: z.uuid().nullable().optional(),
    activityId: z.uuid().nullable().optional(),
    dueDay: dueDaySchema.optional(),
    ...courseFeeShape,
    validFrom: calendarDateSchema.optional(),
    validTo: calendarDateSchema.nullable().optional(),
  })
  .strict()

export const feeDeleteSchema = z.object({ id: z.uuid() }).strict()

/** `payments.course_charges.issue` (course fees spec DD-CF07, #1489): the course fee; the issue day is the club's today. */
export const courseChargesIssueSchema = z.object({ id: z.uuid() }).strict()

export const feeListQuerySchema = z.object({
  ...listQueryBase,
  sortField: z.enum(['name', 'amount', 'validFrom', 'createdAt', 'updatedAt']).optional(),
  period: z.enum(FEE_PERIODS).optional(),
  groupId: z.uuid().optional(),
  activityId: z.uuid().optional(),
})

// --- Discount rules ---

export const discountConditionsSchema = z
  .object({
    feePeriods: z.array(z.enum(FEE_PERIODS)).max(FEE_PERIODS.length).optional(),
    fullRate: z.enum(FULL_RATE_CHILDREN).optional(),
    personIds: z.array(z.uuid()).max(500).optional(),
  })
  .strict()

export const discountRuleCreateSchema = z
  .object({
    name: nameSchema,
    kind: z.enum(DISCOUNT_KINDS),
    percent: z.number().nullable().optional().describe('Whole percent 1–100'),
    amount: z.number().nullable().optional().describe('Grosz'),
    conditions: discountConditionsSchema.optional(),
    ...validityShape,
  })
  .strict()
  .superRefine(refineValidity)

export const discountRuleUpdateSchema = z
  .object({
    id: z.uuid(),
    name: nameSchema.optional(),
    percent: z.number().nullable().optional(),
    amount: z.number().nullable().optional(),
    conditions: discountConditionsSchema.optional(),
    validFrom: calendarDateSchema.optional(),
    validTo: calendarDateSchema.nullable().optional(),
  })
  .strict()

export const discountRuleDeleteSchema = z.object({ id: z.uuid() }).strict()

export const discountRuleListQuerySchema = z.object({
  ...listQueryBase,
  sortField: z.enum(['name', 'kind', 'validFrom', 'createdAt', 'updatedAt']).optional(),
  kind: z.enum(DISCOUNT_KINDS).optional(),
})

// --- Charges ---

export const chargeGenerateSchema = z.object({ period: billingPeriodSchema }).strict()

/** `payments.charge_generations.undo` (#403): the generation; its lock token travels in the platform header. */
export const chargeGenerationUndoSchema = z.object({ id: z.uuid() }).strict()

/** `GET /api/payments/charge-generations` (#403): the club's generations, newest first. */
export const chargeGenerationListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
})

const flagSchema = z.enum(['1', '0', 'true', 'false'])

/** True for a set query flag (`1` or `true`). */
export function flagSet(value: string | undefined): boolean {
  return value === '1' || value === 'true'
}

export const chargeListQuerySchema = z.object({
  ...listQueryBase,
  sortField: z.enum(['periodLabel', 'dueDate', 'createdAt', 'updatedAt']).optional(),
  /** The `period_label`: `YYYY-MM`, `one_off` or `course` (every course label: `course`, `course-{i}`, …; #1489). */
  period: z.string().trim().max(20).optional(),
  payerMissing: flagSchema.optional(),
  personId: z.uuid().optional(),
  payerPersonId: z.uuid().optional(),
  /** Charges the person owes or pays (the person record's "Charges" tab, #295). */
  involvesPersonId: z.uuid().optional(),
  /** One status or several, comma-separated. */
  status: z.string().trim().max(80).optional(),
  generationId: z.uuid().optional(),
  /** `open` or `partially_paid` past the due date in the club's calendar — a derived marker, not a status. */
  overdue: flagSchema.optional(),
  sourceType: z.enum(CHARGE_SOURCE_TYPES).optional(),
  payee: z.enum(PAYEES).optional(),
  /** Charges with a payment of this method that was not reversed (the "Cash payments" perspective). */
  paymentMethod: z.enum(PAYMENT_METHODS).optional(),
  /** Charges holding an online overpayment not refunded yet (the "To refund" perspective, DD-C10). */
  toRefund: flagSchema.optional(),
  /** Informational: the B-21 perspective the client shows; the filters above do the work. */
  perspective: z.enum(CHARGE_PERSPECTIVES).optional(),
})

const reasonSchema = z.string().trim().min(1).max(MAX_REASON_LENGTH)

/** `payments.payments.record`: a cash or transfer payment of the charge `id` (the route's path parameter). */
export const paymentRecordSchema = z
  .object({
    id: z.uuid(),
    amount: z.number().int().min(1).max(MAX_AMOUNT).describe('Grosz (minor units of PLN)'),
    method: z.enum(MANUAL_PAYMENT_METHODS),
    paidOn: calendarDateSchema.describe('The day the money arrived; not in the future'),
    reference: z.string().trim().max(MAX_REFERENCE_LENGTH).nullable().optional().describe('Transfer title or receipt'),
  })
  .strict()

/**
 * `payments.cash.record` ("Accept cash", REQ-031, #114): the payer, their selected open charges, the amount received
 * (at most what remains on them; a lower amount pays the oldest first), the day and whether the payer gets an e-mail.
 */
export const cashRecordSchema = z
  .object({
    payerPersonId: z.uuid(),
    chargeIds: z
      .array(z.uuid())
      .min(1)
      .max(MAX_CASH_CHARGES)
      .refine((ids) => new Set(ids).size === ids.length, { error: 'Each charge may be selected once' }),
    amount: z.number().int().min(1).max(MAX_AMOUNT).describe('Grosz (minor units of PLN)'),
    paidOn: calendarDateSchema.describe('The day the cash was received; not in the future'),
    notify: z.boolean().default(true).describe('E-mail the payer a confirmation with the receipt number'),
    origin: z
      .enum(CASH_ORIGINS)
      .optional()
      .describe('The screen the dialog was opened from (DD-C03); kept in the audit context, changes nothing else'),
  })
  .strict()

// --- External collections and group charges (#1860, D-067 PC-5, PC-6): DI seams, no route ---

const collectorKeySchema = z.string().max(COLLECTOR_KEY_MAX).regex(COLLECTOR_KEY_PATTERN)

/** `payments.externalCollections.record`: a payment on one charge for an external collector a module names. */
export const externalCollectionSchema = z
  .object({
    chargeId: z.uuid(),
    method: z.enum(EXTERNAL_COLLECTION_METHODS),
    amount: z.number().int().min(1).max(MAX_AMOUNT).describe('Grosz (minor units of PLN)'),
    paidOn: calendarDateSchema.describe('The day the money was received; not in the future'),
    collector: z
      .object({
        type: collectorKeySchema.describe("The calling module's collector type"),
        id: z.uuid().describe("The collector's id in the calling module"),
        label: z.string().trim().min(1).max(COLLECTOR_LABEL_MAX).describe('The name the receipt prints'),
      })
      .strict(),
    origin: collectorKeySchema.describe('Where the calling module recorded it'),
    recordedByUserId: z.uuid().nullable().optional().describe('The signed-in user who recorded it, if any'),
  })
  .strict()

/** `payments.chargesOfGroups.chargesOfGroups`: the groups and the period of due dates (both days included). */
export const chargesOfGroupsSchema = z
  .object({
    groupIds: z.array(z.uuid()).max(500),
    period: z
      .object({ from: calendarDateSchema, to: calendarDateSchema })
      .strict()
      .refine((period) => period.from <= period.to, { error: 'The period ends before it starts' }),
  })
  .strict()

// --- Cash handovers (#118, REQ-033, B-33) ---

/** `POST /api/payments/cash-handovers`: the club receives the selected cash payments of one collector. */
export const cashHandoverAcceptSchema = z
  .object({
    collectorPersonId: z.uuid().describe('The person handing the cash over'),
    paymentIds: z
      .array(z.uuid())
      .min(1)
      .max(MAX_HANDOVER_PAYMENTS)
      .refine((ids) => new Set(ids).size === ids.length, { error: 'Each payment may be selected once' })
      .describe("The collector's cash payments received in this handover"),
  })
  .strict()

/** `GET /api/payments/cash-handovers`: the handover history, newest first. */
export const cashHandoverListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(CASH_HANDOVER_STATUSES).optional().describe('Only handovers in this state (D-042)'),
})

/** `POST /api/payments/my-cash-handovers`: the collector sends the selected cash payments they hold (D-042, #791). */
export const cashHandoverSendSchema = z
  .object({
    paymentIds: z
      .array(z.uuid())
      .min(1)
      .max(MAX_HANDOVER_PAYMENTS)
      .refine((ids) => new Set(ids).size === ids.length, { error: 'Each payment may be selected once' })
      .describe('The cash payments with a KP receipt handed over'),
  })
  .strict()

/** The command input of withdrawing, confirming or rejecting a pending handover (the id from the route). */
export const cashHandoverDecisionSchema = z
  .object({
    id: z.uuid(),
    reason: z.string().trim().min(1).max(MAX_REJECTION_REASON).optional(),
  })
  .strict()

/** `POST /api/payments/cash-handovers/{id}/reject`: the difference the confirmer found. */
export const cashHandoverRejectSchema = z
  .object({
    reason: z.string().trim().min(1).max(MAX_REJECTION_REASON).describe('What does not match, shown to the collector'),
  })
  .strict()

// --- "My groups' payments" (#117, REQ-033, DD-31, DD-32) ---

/** `GET /api/payments/group-charges`: the group (default: the first of the caller's groups) and the "To pay" filter. */
export const groupChargesQuerySchema = z.object({
  groupId: z.uuid().optional(),
  due: z
    .enum(['0', '1', 'true', 'false'])
    .optional()
    .transform((value) => value === '1' || value === 'true'),
})

/**
 * `payments.cash.collect` (the coach's "Accept cash"): a child of the caller's group, the child's selected charges of
 * that group (they may have different payers), the amount, the day and whether each payer gets an e-mail.
 */
export const groupCashSchema = z
  .object({
    groupId: z.uuid(),
    participantPersonId: z.uuid(),
    chargeIds: z
      .array(z.uuid())
      .min(1)
      .max(MAX_CASH_CHARGES)
      .refine((ids) => new Set(ids).size === ids.length, { error: 'Each charge may be selected once' }),
    amount: z.number().int().min(1).max(MAX_AMOUNT).describe('Grosz (minor units of PLN)'),
    paidOn: calendarDateSchema.describe('The day the cash was received; not in the future'),
    notify: z.boolean().default(true).describe('E-mail each payer a confirmation with the receipt number'),
  })
  .strict()

/** `payments.group_charges.remind` ("Send reminder"): the child's overdue charges of the group, to their payers. */
export const groupRemindSchema = z.object({ groupId: z.uuid(), participantPersonId: z.uuid() }).strict()

/** `payments.orders.hand_over` ("Hand over kit"): the order, the group it is handed over in, the unpaid warning. */
export const orderHandOverSchema = z
  .object({
    id: z.uuid(),
    groupId: z.uuid().describe("The caller's group the child belongs to (the scope of the handover)"),
    confirmUnpaid: z.boolean().default(false).describe('Hand over a kit that is not fully paid; the charge stays open'),
  })
  .strict()

/** `GET /api/payments/cash/charges` and `/cash/payers`. */
export const cashChargesQuerySchema = z.object({ payerPersonId: z.uuid() })

export const cashPayersQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  /** One payer by id, for a dialog opened with the payer chosen (B-22, DD-C03; #292). */
  personId: z.uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
})

/**
 * `GET /api/payments/lookups` (#245): the names a Finance form offers — `kind` groups (optionally of one section),
 * activities, sections or persons (`search` of three letters or more; a shorter one finds no person).
 */
export const lookupsQuerySchema = z.object({
  kind: z.enum(['groups', 'activities', 'sections', 'persons']),
  search: z.string().trim().max(100).optional(),
  sectionId: z.uuid().optional(),
  ids: z
    .string()
    .trim()
    .max(4000)
    .optional()
    .transform((value) => (value ? value.split(',').filter((id) => id.length > 0) : undefined))
    .pipe(z.array(z.uuid()).max(100).optional()),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
})

/** `payments.charges.cancel`: the charge `id` with a required reason. */
export const chargeCancelSchema = z.object({ id: z.uuid(), reason: reasonSchema }).strict()

/**
 * `payments.charges.create_manual` (#295, DD-C12): a charge entered by hand for the debtor `personId` — a description of
 * 3–200 characters, 1 grosz to PLN 100 000, a due date from 12 months back to 12 months ahead (checked in the command
 * against the club's today) and optionally the payer; without one the *Payer* rule applies.
 */
export const chargeManualCreateSchema = z
  .object({
    personId: z.uuid().describe('The debtor'),
    description: z.string().trim().min(MIN_MANUAL_DESCRIPTION_LENGTH).max(MAX_MANUAL_DESCRIPTION_LENGTH),
    amount: amountSchema,
    dueDate: calendarDateSchema.describe("From 12 months before to 12 months after the club's today"),
    payerPersonId: z
      .uuid()
      .nullable()
      .optional()
      .describe("An active guardian of the debtor, or the adult debtor; omitted: the debtor's primary payer"),
  })
  .strict()

/** `payments.charges.assign_payer` from B-22: the charge `id` (the route's path parameter) and the new payer. */
export const chargeAssignPayerSchema = z.object({ id: z.uuid(), payerPersonId: z.uuid() }).strict()

/** `payments.charges.assign_payer` run by the guardianship subscriber: the ward whose primary payer is assigned. */
export const chargeAssignWardPayerSchema = z.object({ wardPersonId: z.uuid() }).strict()

/** `payments.payments.reverse`: the payment `id` with a required reason. */
export const paymentReverseSchema = z.object({ id: z.uuid(), reason: reasonSchema }).strict()

// --- Online checkout (#110, DD-42) ---

/** The most charges one checkout pays. */
export const MAX_CHECKOUT_CHARGES = 50

/** `POST /api/payments/checkout` (+ `/quote`): the open charges the payer selected. */
export const checkoutSchema = z
  .object({
    chargeIds: z
      .array(z.uuid())
      .min(1)
      .max(MAX_CHECKOUT_CHARGES)
      .refine((ids) => new Set(ids).size === ids.length, { error: 'Each charge once' }),
  })
  .strict()

/**
 * `payments.payments.refund`: the online payment `id`, the grosz to refund (all of what is not refunded yet when
 * omitted), a required reason and the operation id that makes a retry return the same refund (S10.4).
 */
export const paymentRefundSchema = z
  .object({
    id: z.uuid(),
    amount: z.number().int().min(1).max(MAX_AMOUNT).optional().describe('Grosz; the unrefunded part when omitted'),
    reason: reasonSchema,
    operationId: z.uuid().describe('The same id on a retry returns the same refund'),
  })
  .strict()

// --- Scheduled jobs (payments parity spec DD-C08, #301) ---

/** The input of the four job commands: an optional clock for the operator CLI and the integration tests. */
export const paymentsJobSchema = z.object({ now: z.iso.datetime({ offset: true }).optional() }).strict()

// --- Settings ---

export const paymentsSettingsUpdateSchema = z
  .object({
    coachFeeAccess: z.enum(COACH_FEE_ACCESS).optional(),
    autoBookBankMatches: z.boolean().optional(),
    onlineMethods: z
      .array(z.string())
      .max(10)
      .optional()
      .describe(
        'The offered online methods: a non-empty subset of `card`, `blik`, `p24` (422 `online_methods_invalid`)',
      ),
    // "Automatic charges and reminders" (B-20; payments parity spec DD-C08, DD-C09; #301).
    autoGenerateCharges: z.boolean().optional(),
    generationDay: z
      .number()
      .int({ error: 'payments.settings.validation.generationDay' })
      .min(MIN_GENERATION_DAY, { error: 'payments.settings.validation.generationDay' })
      .max(MAX_GENERATION_DAY, { error: 'payments.settings.validation.generationDay' })
      .optional(),
    overdueReminders: z.boolean().optional(),
    // "Leaving mid-course" (course fees spec DD-CF06, Q-CF07; #1492).
    courseLeaveRule: z.enum(COURSE_LEAVE_RULES).optional(),
  })
  .strict()

/** The treasurer's reason for an edited refund or a waiver (course fees spec REQ-CF09; #1492): 1–200 characters. */
const courseLeaveReasonSchema = z
  .string()
  .trim()
  .min(1)
  .max(MAX_COURSE_LEAVE_REASON)
  .describe('Why the refund was edited or the settlement waived; at most 200 characters')

/**
 * `payments.course_leaves.confirm` (course fees spec *API* → `POST /api/course-leaves/{id}/confirm`; #1492): the
 * proposal's `updatedAt` (409 `course_leave_stale` for another version), optionally an edited refund in grosz with a
 * reason.
 */
export const courseLeaveConfirmSchema = z
  .object({
    id: z.uuid(),
    updatedAt: z.string().min(1).describe("The proposal's `updatedAt` as read"),
    refundAmount: z.number().int().min(0).max(MAX_AMOUNT).optional().describe('An edited refund, grosz'),
    reason: courseLeaveReasonSchema.optional(),
  })
  .strict()

/** `payments.course_leaves.waive` (#1492): the proposal's `updatedAt` and an optional reason. */
export const courseLeaveWaiveSchema = z
  .object({
    id: z.uuid(),
    updatedAt: z.string().min(1).describe("The proposal's `updatedAt` as read"),
    reason: courseLeaveReasonSchema.optional(),
  })
  .strict()

// --- Order campaigns (#115, REQ-032, DD-30) ---

const sizesSchema = z
  .array(z.string().trim().min(1).max(SIZE_MAX))
  .max(MAX_PRODUCT_SIZES)
  .refine((sizes) => new Set(sizes).size === sizes.length, { error: 'payments.orders.validation.sizesUnique' })
  .default([])

/**
 * A product of the campaign form. `key` ties a set to its products (`componentKeys`); for a stored product it is its
 * id, and `id` names the product an update changes (a product the update no longer sends is removed).
 */
export const orderProductInputSchema = z
  .object({
    id: z.uuid().optional(),
    key: z.string().trim().min(1).max(60),
    name: z.string().trim().min(1).max(PRODUCT_NAME_MAX),
    kind: z.enum(PRODUCT_KINDS).default('item'),
    componentKeys: z.array(z.string().trim().min(1).max(60)).max(MAX_CAMPAIGN_PRODUCTS).default([]),
    sizesChild: sizesSchema,
    sizesAdult: sizesSchema,
    priceChild: z.number().int().min(0).max(MAX_AMOUNT).describe('Grosz; for a set, the set price'),
    priceAdult: z.number().int().min(0).max(MAX_AMOUNT).nullable().optional().describe('Grosz, for adult sizes'),
    requiredAnswer: z.boolean().default(false),
  })
  .strict()

const campaignFields = {
  name: z.string().trim().min(CAMPAIGN_NAME_MIN).max(CAMPAIGN_NAME_MAX),
  description: z.string().trim().max(CAMPAIGN_DESCRIPTION_MAX).nullable().optional(),
  sectionId: z.uuid(),
  groupIds: z
    .array(z.uuid())
    .min(1, { error: 'payments.orders.validation.groupsRequired' })
    .max(MAX_CAMPAIGN_GROUPS)
    .refine((ids) => new Set(ids).size === ids.length, { error: 'payments.orders.validation.groupsRequired' }),
  closesOn: calendarDateSchema.describe('The orders deadline; not before today'),
  paymentDueOn: calendarDateSchema.describe('The payment deadline; not before the orders deadline'),
  askPrintName: z.boolean().default(false),
  askPrintNumber: z.boolean().default(false),
  notesLabel: z.string().trim().max(CAMPAIGN_TEXT_MAX).nullable().optional(),
  supplierName: z.string().trim().max(CAMPAIGN_TEXT_MAX).nullable().optional(),
  products: z.array(orderProductInputSchema).min(1).max(MAX_CAMPAIGN_PRODUCTS),
}

/** `payments.order_campaigns.create`: the form; `open` also opens collection ("Save and open collection"). */
export const orderCampaignCreateSchema = z.object({ ...campaignFields, open: z.boolean().default(false) }).strict()

/** `payments.order_campaigns.update`: the whole form again (products nested), in `draft` or `open` only. */
export const orderCampaignUpdateSchema = z
  .object({ id: z.uuid(), ...campaignFields, open: z.boolean().default(false) })
  .strict()

export const orderCampaignListQuerySchema = z.object({
  ...listQueryBase,
  sortField: z.enum(['name', 'closesOn', 'createdAt', 'updatedAt']).optional(),
  status: z.enum(CAMPAIGN_STATUSES).optional(),
  sectionId: z.uuid().optional(),
})

/** `payments.order_campaigns.transition`: the campaign `id` and the action of the route. */
export const orderCampaignTransitionSchema = z.object({ id: z.uuid(), action: z.enum(CAMPAIGN_ACTIONS) }).strict()

/** `payments.order_campaigns.remind`: e-mail the guardians of children without an order (optionally one group). */
export const orderCampaignRemindSchema = z.object({ id: z.uuid(), groupId: z.uuid().optional() }).strict()

export const orderCampaignSummaryQuerySchema = z.object({ format: z.enum(['json', 'csv']).default('json') })

export const ordersListQuerySchema = z.object({
  campaignId: z.uuid(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
})

// --- Bank statement import (#113, REQ-030) ---

const columnNameSchema = z.string().trim().min(1).max(100)

/** The treasurer's CSV column mapping: the header text of each column in the bank's file. */
export const columnProfileSchema = z
  .object({
    date: columnNameSchema.optional(),
    amount: columnNameSchema.optional(),
    sender: columnNameSchema.optional(),
    title: columnNameSchema.optional(),
    account: columnNameSchema.optional(),
  })
  .strict()

/** `payments.bank_imports.create`: the text fields next to the file (the format is detected when omitted). */
export const bankImportCreateSchema = z
  .object({
    format: z
      .enum(BANK_FORMATS)
      .nullable()
      .optional()
      .describe('`csv` or `mt940`; detected from the content when omitted'),
    columnProfile: columnProfileSchema.nullable().optional(),
  })
  .strict()

export const bankImportListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
})

export const bankTransactionListQuerySchema = z.object({
  status: z.enum(BANK_TRANSACTION_STATUSES).optional(),
  importId: z.uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
})

/** Confirm, Restore and Undo of the transfer `id` (the route's path parameter). */
export const bankTransactionActionSchema = z.object({ id: z.uuid() }).strict()

/** Assign (or change) the payer of the transfer `id`; it is recorded against their open charges, oldest first. */
export const bankTransactionAssignSchema = z.object({ id: z.uuid(), payerPersonId: z.uuid() }).strict()

/** Skip the transfer `id` with its reason (a donation, a grant, a refund, other) and an optional note. */
export const bankTransactionIgnoreSchema = z
  .object({
    id: z.uuid(),
    reason: z.enum(BANK_SKIP_REASONS),
    note: z.string().trim().max(MAX_SKIP_NOTE_LENGTH).nullable().optional(),
  })
  .strict()

// --- Guardian orders (#116, REQ-032, M-17, M-19) ---

const orderFields = {
  setSelected: z.boolean().default(false).describe('The set is ordered (its products at the set price)'),
  choices: z
    .record(z.uuid(), z.string().trim().min(1).max(SIZE_MAX))
    .refine((choices) => Object.keys(choices).length <= MAX_CAMPAIGN_PRODUCTS)
    .default({})
    .describe('Product id → a size, `none` ("Not ordering") or `yes` (a product without a size)'),
  printName: z.string().trim().max(PRINT_NAME_MAX).nullable().optional(),
  printNumber: z.number().int().min(PRINT_NUMBER_MIN).max(PRINT_NUMBER_MAX).nullable().optional(),
  contactEmail: z.email().max(254),
  contactPhone: z.string().trim().min(3).max(CONTACT_PHONE_MAX),
  notes: z.string().trim().max(ORDER_NOTES_MAX).nullable().optional(),
}

/** `payments.orders.place`: one child's order in a campaign. */
export const orderPlaceSchema = z
  .object({ campaignId: z.uuid(), participantPersonId: z.uuid(), ...orderFields })
  .strict()

/** `payments.orders.update`: the whole order again; the lock token is the order's `updatedAt`. */
export const orderUpdateSchema = z.object({ id: z.uuid(), ...orderFields }).strict()

export const orderCancelSchema = z.object({ id: z.uuid() }).strict()

/** The body of `POST /api/payments/order-links/{token}/orders`: a new order, or a change when `id` is sent. */
export const orderLinkWriteSchema = z
  .object({ id: z.uuid().optional(), participantPersonId: z.uuid().optional(), ...orderFields })
  .strict()

/** `POST /api/payments/public/order-campaigns/{id}/link-request`: the address and the club of the share link. */
export const orderLinkRequestSchema = z
  .object({ email: z.email().max(254), clubSlug: z.string().trim().min(1).max(120) })
  .strict()

// --- The club's own Stripe keys (club payments spec REQ-012b, DD-43; #1147) ---

const stripeKeyInput = z.string().trim().min(1).max(255)

/**
 * `PUT /api/payments/stripe-keys`: all three keys, entered again on every change (write-only: the page never holds a
 * stored key). The shape (`pk_`/`sk_` of one mode, `whsec_`) answers 422 `stripe_key_invalid` or
 * `stripe_keys_mode_mismatch`; a key Stripe refuses answers 422 `stripe_account_unreachable`.
 */
export const stripeKeysSaveSchema = z
  .object({
    publishableKey: stripeKeyInput.describe('The publishable key, `pk_test_…` or `pk_live_…`'),
    secretKey: stripeKeyInput.describe('The secret key of the same mode, `sk_test_…` or `sk_live_…`'),
    webhookSecret: stripeKeyInput.describe("The webhook endpoint's signing secret, `whsec_…`"),
  })
  .strict()
