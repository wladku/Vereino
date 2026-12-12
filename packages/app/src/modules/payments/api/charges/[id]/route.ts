// `GET /api/payments/charges/{id}` — one charge with its payments (payments spec API table, REQ-011, REQ-012; B-22;
// issue #109): the B-21 fields with the debtor's and payer's names, what was paid, what remains, the overdue marker
// in the club's calendar, and every payment — date, method, title or receipt, who received it, amount, and whether
// it was reversed, and where it came from (`source`: "bank statement" for an imported transfer, #292); a rental charge
// adds its payer and payee institutions and the typed-in renter's name (#291). A charge without a payer lists who may
// pay it (`payerOptions`: the debtor's active guardians, then the debtor when adult; B-22 "Assign payer", #295).
// An online payment carries what is still `refundable` and its `refunds[]` (B-22 "Refund", REQ-C08, #296).
// `updatedAt` is the lock token the payment, cancellation and reversal commands expect.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import {
  assertInScope,
  commandContextForRequest,
  errorResponse,
  scopeContract,
  trustedScopeOf,
} from '@/modules/foundation'
import {
  amountDueOf,
  isOverdue,
  paidTotal,
  paymentSourceOf,
  refundableOf,
  refundsByPayment,
  remainingOf,
} from '../../../lib/charge-ledger'
import { payerOptionIds } from '../../../lib/manual-charges'
import { clubClock, findInstitutions, findPersons, payerFactsOf } from '../../../services/directory'
import { chargePayments, findCharge } from '../../../services/ledger'
import { courseOfCharges } from '../../../services/course-charges'
import { discountRuleNames } from '../../../services/read'
import { PAYMENTS_READ_KINDS, chargeListItemSchema, errorSchema } from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['payments.view'] },
}

const paramsSchema = z.object({ id: z.uuid() })

const personSchema = z.object({ firstName: z.string(), lastName: z.string() }).nullable()

const refundSchema = z.object({
  id: z.uuid().describe('The reversing entry'),
  amount: z.number().int().describe('Grosz refunded (positive)'),
  paidOn: z.string(),
  reason: z.string().nullable(),
  gatewayRefundId: z.string().nullable(),
})

const paymentSchema = z.object({
  id: z.uuid(),
  amount: z.number().int().describe('Grosz; negative for a reversing entry'),
  method: z.string(),
  paidOn: z.string(),
  reference: z.string().nullable().describe('Transfer title or receipt; the reason of a reversing entry'),
  receivedBy: personSchema,
  source: z
    .enum(['manual', 'bank_statement', 'cash', 'online'])
    .describe('Where the payment came from; `bank_statement` is a booked transfer of an imported statement (#292)'),
  reversesPaymentId: z.string().nullable(),
  reversed: z.boolean().describe('A reversing entry names this payment'),
  overpayment: z
    .boolean()
    .describe('An online share whose charge was no longer open: money to refund, not paid (#110)'),
  gatewayRefundId: z.string().nullable().describe("The provider's refund id of an online refund"),
  refundable: z
    .number()
    .int()
    .describe('Grosz still refundable through the gateway: an online payment less its refunds; 0 otherwise (#296)'),
  refunds: z
    .array(refundSchema)
    .describe('The refunds of an online payment, oldest first; empty for any other payment (#296)'),
  createdAt: z.string(),
})

const payerOptionSchema = z.object({ id: z.uuid(), firstName: z.string(), lastName: z.string() })

const detailSchema = chargeListItemSchema.extend({
  payerOptions: z
    .array(payerOptionSchema)
    .describe("Who may pay a charge without a payer: the debtor's active guardians, then the debtor when adult"),
  paid: z.number().int(),
  remaining: z.number().int(),
  overdue: z.boolean(),
  payments: z.array(paymentSchema),
})

function calendarDate(value: unknown): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10)
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = paramsSchema.parse(await context.params)
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const charge = await findCharge(ctx.container, scope, id)
    if (!charge) return Response.json({ error: 'Not found' }, { status: 404 })
    await assertInScope(await scopeContract.resolve(ctx), PAYMENTS_READ_KINDS, {
      id: charge.id,
      tenantId: charge.tenantId,
      organizationId: charge.organizationId,
    })
    const payments = await chargePayments(ctx.container, scope, charge.id)
    const clock = await clubClock(ctx.container, scope)
    const facts =
      charge.payerMissing && charge.personId
        ? await payerFactsOf(ctx.container, scope, charge.personId, clock.today)
        : null
    const optionIds = facts ? payerOptionIds(facts) : []
    const personIds = [
      charge.personId,
      charge.payerPersonId,
      ...payments.map((row) => row.recordedByPersonId),
      ...optionIds,
    ].filter((value): value is string => !!value)
    const institutionIds = [charge.payerInstitutionId, charge.payeeInstitutionId].filter(
      (value): value is string => !!value,
    )
    const [persons, institutions, ruleNames, courses] = await Promise.all([
      findPersons(ctx.container, scope, personIds),
      findInstitutions(ctx.container, scope, institutionIds),
      discountRuleNames(ctx.container, scope, charge.discountRuleId ? [charge.discountRuleId] : []),
      courseOfCharges(ctx.container, scope, [charge]),
    ])
    const nameOf = (personId: string | null | undefined) => {
      const person = personId ? persons.get(personId) : undefined
      return person ? { firstName: person.firstName, lastName: person.lastName } : null
    }
    const reversed = new Set(payments.flatMap((row) => (row.reversesPaymentId ? [row.reversesPaymentId] : [])))
    const refunds = refundsByPayment(payments)
    const amountDue = amountDueOf(charge)
    const paid = paidTotal(payments.filter((row) => !row.isOverpayment))
    const dueDate = calendarDate(charge.dueDate)
    return Response.json({
      id: charge.id,
      sourceType: charge.sourceType,
      sourceId: charge.sourceId ?? null,
      personId: charge.personId ?? null,
      person: nameOf(charge.personId),
      payerPersonId: charge.payerPersonId ?? null,
      payer: nameOf(charge.payerPersonId),
      payerMissing: charge.payerMissing,
      payerInstitutionId: charge.payerInstitutionId ?? null,
      payerInstitution: charge.payerInstitutionId ? (institutions.get(charge.payerInstitutionId) ?? null) : null,
      payeeInstitutionId: charge.payeeInstitutionId ?? null,
      payeeInstitution: charge.payeeInstitutionId ? (institutions.get(charge.payeeInstitutionId) ?? null) : null,
      payerLabel: charge.payerLabel ?? null,
      payerOptions: optionIds.flatMap((personId) => {
        const person = persons.get(personId)
        return person ? [{ id: person.id, firstName: person.firstName, lastName: person.lastName }] : []
      }),
      periodLabel: charge.periodLabel ?? null,
      course: courses.get(charge.id) ?? null,
      description: charge.description,
      amount: charge.amount,
      discountAmount: charge.discountAmount,
      amountDue,
      discountRuleId: charge.discountRuleId ?? null,
      discountRuleName: charge.discountRuleId ? (ruleNames.get(charge.discountRuleId) ?? null) : null,
      dueDate,
      payee: charge.payee,
      status: charge.status,
      generationId: charge.generationId ?? null,
      cancelReason: charge.cancelReason ?? null,
      paid,
      remaining: charge.status === 'cancelled' ? 0 : remainingOf(amountDue, paid),
      overdue: isOverdue({ status: charge.status, dueDate }, clock.today),
      createdAt: charge.createdAt.toISOString(),
      updatedAt: charge.updatedAt.toISOString(),
      payments: payments.map((row) => ({
        id: row.id,
        amount: row.amount,
        method: row.method,
        paidOn: calendarDate(row.paidOn),
        reference: row.reference ?? null,
        receivedBy: nameOf(row.recordedByPersonId),
        source: paymentSourceOf(row),
        reversesPaymentId: row.reversesPaymentId ?? null,
        reversed: reversed.has(row.id),
        overpayment: row.isOverpayment,
        gatewayRefundId: row.gatewayRefundId ?? null,
        refundable: refundableOf(row, refunds.get(row.id) ?? []),
        refunds: (refunds.get(row.id) ?? []).map((refund) => ({
          id: refund.id,
          amount: -refund.amount,
          paidOn: calendarDate(refund.paidOn),
          reason: refund.reference ?? null,
          gatewayRefundId: refund.gatewayRefundId ?? null,
        })),
        createdAt: row.createdAt.toISOString(),
      })),
    })
  } catch (error: unknown) {
    return errorResponse(error, 'payments.charges.detail')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Payments',
  summary: 'Charge detail',
  methods: {
    GET: {
      summary: 'Read one charge with its payments',
      description:
        'The charge with the debtor and payer names (for a rental charge the payer and payee institutions and the typed-in renter; for a charge without a payer who may pay it, `payerOptions`), what was paid (reversing entries included), what remains, the overdue marker and its payments, oldest first. `updatedAt` is the lock token of the payment, cancellation and reversal commands.',
      responses: [{ status: 200, description: 'The charge', schema: detailSchema }],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'scope_denied', schema: errorSchema },
        { status: 404, description: 'Not found', schema: errorSchema },
      ],
    },
  },
}
