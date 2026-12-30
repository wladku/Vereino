// Fixtures of the `payments` tests (payments spec phase 4 steps 2, 3, 4 and 8, TEST-018, TEST-048, TEST-020, TEST-019,
// TEST-021, TEST-057, TEST-043, TEST-042; issues #108, #109, #110, #114, #113): fee schedules, discount rules, the period generator,
// the charge list, the charge ledger, the undo probe (#184), the online checkout through the gateway test adapter and
// "Accept cash" and the bank statement import.
import { execFile, spawnSync } from 'node:child_process'
import { createHmac } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, type APIRequestContext } from '@playwright/test'
import { setRoleAclFeatures } from '@open-mercato/core/helpers/integration/authFixtures'
import { zoneInstant } from './activities'
import { APP_ROOT, OPTIMISTIC_LOCK_HEADER, calendarDate, call, mercato, type Club } from './club'

export type CodedBody = { error?: string; code?: string }

export type GenerationResult = CodedBody & {
  generationId?: string
  period?: string
  created?: number
  skipped?: number
  payerMissing?: number
}

export type ChargeItem = {
  id: string
  sourceId: string | null
  personId: string | null
  person?: { firstName: string; lastName: string } | null
  payerPersonId: string | null
  payerMissing: boolean
  sourceType?: string | null
  payee?: string | null
  payerInstitution?: { id: string; name: string } | null
  payeeInstitution?: { id: string; name: string } | null
  payerLabel?: string | null
  periodLabel: string | null
  description: string | null
  amount: number
  discountAmount: number
  amountDue: number
  discountRuleId: string | null
  discountRuleName?: string | null
  dueDate: string | null
  status: string | null
  generationId: string | null
}

/** The billing period `offset` months after the club's current month. */
export function periodFromNow(offset: number): string {
  const today = calendarDate()
  const index = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1 + offset
  return `${String(Math.floor(index / 12))}-${String((index % 12) + 1).padStart(2, '0')}`
}

export async function postFee(request: APIRequestContext, token: string, data: Record<string, unknown>) {
  return call<CodedBody & { id?: string }>(request, 'POST', '/api/payments/fees', token, { data })
}

export async function createFee(request: APIRequestContext, token: string, data: Record<string, unknown>) {
  const result = await postFee(request, token, data)
  expect(result.status, `POST /api/payments/fees ${JSON.stringify(result.body)}`).toBe(201)
  return String(result.body?.id)
}

export async function postDiscountRule(request: APIRequestContext, token: string, data: Record<string, unknown>) {
  return call<CodedBody & { id?: string }>(request, 'POST', '/api/payments/discount-rules', token, { data })
}

export async function createDiscountRule(request: APIRequestContext, token: string, data: Record<string, unknown>) {
  const result = await postDiscountRule(request, token, data)
  expect(result.status, `POST /api/payments/discount-rules ${JSON.stringify(result.body)}`).toBe(201)
  return String(result.body?.id)
}

export async function generate(request: APIRequestContext, token: string, period: string) {
  return call<GenerationResult>(request, 'POST', '/api/payments/charges/generate', token, { data: { period } })
}

export async function listCharges(request: APIRequestContext, token: string, query: string): Promise<ChargeItem[]> {
  const result = await call<{ items?: ChargeItem[] }>(
    request,
    'GET',
    `/api/payments/charges?pageSize=100${query}`,
    token,
  )
  expect(result.status, `GET /api/payments/charges ${JSON.stringify(result.body)}`).toBe(200)
  return result.body?.items ?? []
}

/** The one charge of `personId` for `feeId` among `charges`. */
export function chargeOf(charges: readonly ChargeItem[], personId: string, feeId: string): ChargeItem {
  const found = charges.filter((charge) => charge.personId === personId && charge.sourceId === feeId)
  expect(found, `one charge of ${personId} for ${feeId}`).toHaveLength(1)
  return found[0]
}

// --- The charge ledger (phase 4 step 3, TEST-020; issue #109) ---

export type ChargePaymentItem = {
  id: string
  amount: number
  method: string
  paidOn: string
  reference: string | null
  receivedBy: { firstName: string; lastName: string } | null
  /** Where the payment came from (#292): `manual`, `bank_statement`, `cash` or `online`. */
  source?: string
  reversesPaymentId: string | null
  reversed: boolean
  overpayment?: boolean
  gatewayRefundId?: string | null
  /** Grosz still refundable through the gateway (#296). */
  refundable?: number
  refunds?: Array<{ id: string; amount: number; paidOn: string; reason: string | null; gatewayRefundId: string | null }>
}

export type ChargeDetail = ChargeItem & {
  payee: string | null
  cancelReason: string | null
  paid: number
  remaining: number
  overdue: boolean
  updatedAt: string
  payments: ChargePaymentItem[]
}

export type LedgerResult = CodedBody & {
  paymentId?: string
  chargeStatus?: string
  remaining?: number
  remainingAmount?: number
  updatedAt?: string
  status?: string
}

export async function getCharge(request: APIRequestContext, token: string, id: string): Promise<ChargeDetail> {
  const result = await call<ChargeDetail>(request, 'GET', `/api/payments/charges/${id}`, token)
  expect(result.status, `GET /api/payments/charges/${id} ${JSON.stringify(result.body)}`).toBe(200)
  return result.body as ChargeDetail
}

function lockHeaders(lock: string | null | undefined): Record<string, string> {
  return lock ? { [OPTIMISTIC_LOCK_HEADER]: lock } : {}
}

export async function recordPayment(
  request: APIRequestContext,
  token: string,
  chargeId: string,
  lock: string | null | undefined,
  data: Record<string, unknown>,
) {
  return call<LedgerResult>(request, 'POST', `/api/payments/charges/${chargeId}/payments`, token, {
    data,
    headers: lockHeaders(lock),
  })
}

export async function cancelCharge(
  request: APIRequestContext,
  token: string,
  chargeId: string,
  lock: string | null | undefined,
  data: Record<string, unknown>,
) {
  return call<LedgerResult>(request, 'POST', `/api/payments/charges/${chargeId}/cancel`, token, {
    data,
    headers: lockHeaders(lock),
  })
}

export async function reversePayment(
  request: APIRequestContext,
  token: string,
  paymentId: string,
  lock: string | null | undefined,
  data: Record<string, unknown>,
) {
  return call<LedgerResult>(request, 'POST', `/api/payments/payments/${paymentId}/reverse`, token, {
    data,
    headers: lockHeaders(lock),
  })
}

// --- The online checkout (phase 4 step 4, TEST-019, TEST-021, TEST-055, TEST-057; issue #110) ---

/**
 * The gateway test adapter's webhook secret and signature header (`payments/services/test-gateway.ts`), registered
 * only under `OM_INTEGRATION_TEST`; repeated here because the tests do not import app modules.
 */
const TEST_GATEWAY_WEBHOOK_SECRET = 'vereino-integration-test-gateway'
const TEST_GATEWAY_SIGNATURE_HEADER = 'x-vereino-test-signature'

export type Quote = CodedBody & { amount?: number; feeAmount?: number; total?: number; feeMode?: string }

export type StartedCheckout = Quote & {
  checkoutId?: string
  providerKey?: string
  clientSession?: {
    type: string
    rendererKey?: string
    payload?: { sessionId?: string; paymentTypes?: string[] }
  } | null
}

export type RefreshedCheckout = CodedBody & {
  id?: string
  status?: string
  state?: string
  amountMismatch?: boolean
  charges?: { id: string; status: string }[]
}

export type MyChargesResult = CodedBody & {
  items?: {
    id: string
    status: string
    payable: boolean
    payerMissing: boolean
    remaining: number
    discountAmount?: number
    discountName?: string | null
    /** The group of the fee the charge was issued for (#2122). */
    groupId?: string | null
  }[]
  total?: number
  checkouts?: { id: string; state: string }[]
  history?: { id: string; status: string; periodLabel: string | null; groupId?: string | null }[]
  transfer?: { bankAccount: string | null; recipient: string | null; payerCode: string } | null
  /** The wards another guardian pays: first names only (#298, DD-C06). */
  otherPayers?: { wardFirstName: string; payerFirstName: string }[]
}

export type MyPaymentsSummary = CodedBody & {
  state?: 'due' | 'paid' | 'guardian_pays' | 'other_pays'
  payerFirstName?: string
  otherPayers?: { wardFirstName: string; payerFirstName: string }[]
  openTotal?: number
  openCount?: number
  nearestDueDate?: string
  overdue?: boolean
}

export async function myPaymentsSummary(request: APIRequestContext, token: string) {
  return call<MyPaymentsSummary>(request, 'GET', '/api/payments/my-charges/summary', token)
}

export type PaymentsDashboardResult = CodedBody & {
  overdue?: { total: number; charges: number; families: number; withoutPayer: number }
  withoutPayer?: {
    charges: number
    items: {
      id: string
      description: string
      period: string | null
      person: { firstName: string; lastName: string } | null
    }[]
    more: number
  }
  toRefund?: { count: number }
  bank?: { toDecide: number }
  campaigns?: {
    id: string
    name: string
    status: string
    orders: number
    children: number
    paid: number
    value: number
  }[]
  campaignsRunning?: number
}

export async function paymentsDashboard(request: APIRequestContext, token: string) {
  return call<PaymentsDashboardResult>(request, 'GET', '/api/payments/dashboard', token)
}

/** `GET /api/payments/dashboard?only=counts` — spec N's menu counts (#297). */
export async function paymentsDashboardCounts(request: APIRequestContext, token: string, only = 'counts') {
  return call<CodedBody & Pick<PaymentsDashboardResult, 'bank' | 'campaignsRunning'>>(
    request,
    'GET',
    `/api/payments/dashboard?only=${encodeURIComponent(only)}`,
    token,
  )
}

export async function myCharges(request: APIRequestContext, token: string) {
  return call<MyChargesResult>(request, 'GET', '/api/payments/my-charges?pageSize=100', token)
}

export async function quote(request: APIRequestContext, token: string, chargeIds: string[]) {
  return call<Quote>(request, 'POST', '/api/payments/checkout/quote', token, { data: { chargeIds } })
}

export async function startCheckout(request: APIRequestContext, token: string, chargeIds: string[]) {
  return call<StartedCheckout>(request, 'POST', '/api/payments/checkout', token, { data: { chargeIds } })
}

/** Starts a checkout that must succeed; returns its id and the test gateway's session id. */
export async function checkout(request: APIRequestContext, token: string, chargeIds: string[]) {
  const started = await startCheckout(request, token, chargeIds)
  expect(started.status, `POST /api/payments/checkout ${JSON.stringify(started.body)}`).toBe(201)
  const sessionId = started.body?.clientSession?.payload?.sessionId
  expect(sessionId, 'the test gateway session id').toBeTruthy()
  return { checkoutId: String(started.body?.checkoutId), sessionId: String(sessionId), body: started.body }
}

export async function refreshCheckout(request: APIRequestContext, token: string, checkoutId: string) {
  return call<RefreshedCheckout>(request, 'POST', `/api/payments/checkouts/${checkoutId}/refresh`, token)
}

/**
 * Sets the test gateway's provider state with a signed webhook. `notify: false` sends `payment.silent`, which changes
 * only the provider state (no gateway event: the delayed-webhook and late-capture cases). `amountReceived` in złoty.
 */
export async function gatewayWebhook(
  request: APIRequestContext,
  input: { sessionId: string; status: string; amountReceived?: number; eventId?: string; notify?: boolean },
) {
  const raw = JSON.stringify({
    id: input.eventId ?? `evt_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    type: input.notify === false ? 'payment.silent' : 'payment.updated',
    data: { id: input.sessionId, status: input.status, amountReceived: input.amountReceived },
  })
  const signature = createHmac('sha256', TEST_GATEWAY_WEBHOOK_SECRET).update(raw, 'utf-8').digest('hex')
  const response = await request.post('/api/payment_gateways/webhook/vereino_test', {
    data: raw,
    headers: { 'content-type': 'application/json', [TEST_GATEWAY_SIGNATURE_HEADER]: signature },
  })
  expect(response.status(), `webhook ${input.status} ${await response.text()}`).toBe(202)
}

export async function refundPayment(
  request: APIRequestContext,
  token: string,
  paymentId: string,
  lock: string | null | undefined,
  data: Record<string, unknown>,
) {
  return call<LedgerResult & { gatewayRefundId?: string; refunded?: number }>(
    request,
    'POST',
    `/api/payments/payments/${paymentId}/refund`,
    token,
    { data, headers: lockHeaders(lock) },
  )
}

const UNDO_PROBE = path.join(APP_ROOT, '.ai', 'qa', 'tests', '_fixtures', 'payments-undo-probe', 'probe.mjs')

export type UndoProbeResult = {
  error: string | null
  events: Array<{ event: string; payload: Record<string, unknown> }>
}

/**
 * Replays `undoToken` through the command bus in a probe process as `userId` of the club and returns the `payments.*`
 * events it emitted (#184); `failAuditWrite` makes the bus's audit write fail, so the replay rolls back after the undo
 * handler ran. The probe gets its own private queue directory.
 */
export function undoInProbe(
  scope: { tenantId: string; organizationId: string },
  input: { userId: string; undoToken: string; failAuditWrite?: boolean },
): UndoProbeResult {
  const queueDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-probe-queue-'))
  try {
    const run = spawnSync(process.execPath, [UNDO_PROBE, JSON.stringify({ ...scope, ...input })], {
      cwd: APP_ROOT,
      env: { ...process.env, QUEUE_BASE_DIR: queueDir },
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 300_000,
    })
    const last = run.stdout.trimEnd().split(/\r?\n/).pop() ?? ''
    if (run.status !== 0 || !last.startsWith('{')) {
      throw new Error(
        `[internal] the payments undo probe exited ${String(run.status)}: ${run.stderr}\n${run.stdout.slice(-4000)}`,
      )
    }
    return JSON.parse(last) as UndoProbeResult
  } finally {
    fs.rmSync(queueDir, { recursive: true, force: true })
  }
}

const CHARGE_SERVICE_PROBE = path.join(
  APP_ROOT,
  '.ai',
  'qa',
  'tests',
  '_fixtures',
  'payments-charge-service-probe',
  'probe.mjs',
)

export type ChargeServiceProbeResult = {
  noPayer: { status: number | null; code: string | null } | null
  noPayerRows: number
  chargeId: string
  againChargeId: string
  rows: number
  status: string | null
  labelStoredPlain: boolean
  labelStored: boolean
  events: { insideTransaction: number; beforeAfterCommit: number; afterCommit: number; afterSecondCreate: number }
  statusOf: Record<string, string>
}

/**
 * Calls `payments.chargeService` directly in a probe process as `userId` of the club (#291): a rental without a payer,
 * a rental of a typed-in renter created twice, and `statusOf` with the given ids. The probe gets its own private queue
 * directory.
 */
export function chargeServiceInProbe(
  scope: { tenantId: string; organizationId: string },
  input: { userId: string; statusOf: string[] },
): ChargeServiceProbeResult {
  const queueDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-probe-queue-'))
  try {
    const run = spawnSync(process.execPath, [CHARGE_SERVICE_PROBE, JSON.stringify({ ...scope, ...input })], {
      cwd: APP_ROOT,
      env: { ...process.env, QUEUE_BASE_DIR: queueDir },
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 300_000,
    })
    const last = run.stdout.trimEnd().split(/\r?\n/).pop() ?? ''
    if (run.status !== 0 || !last.startsWith('{')) {
      throw new Error(
        `[internal] the payments charge service probe exited ${String(run.status)}: ${run.stderr}\n${run.stdout.slice(-4000)}`,
      )
    }
    return JSON.parse(last) as ChargeServiceProbeResult
  } finally {
    fs.rmSync(queueDir, { recursive: true, force: true })
  }
}

const COLLECTOR_SEAMS_PROBE = path.join(
  APP_ROOT,
  '.ai',
  'qa',
  'tests',
  '_fixtures',
  'collector-seams-probe',
  'probe.mjs',
)

export type CollectorOutcome =
  | { ok: true; result: Record<string, unknown> & { paymentId: string; receiptNumber: string | null } }
  | { ok: false; status: number | null; code: string | null; message: string | null }

/**
 * Runs the collector seams probe (`collector-seams-probe/probe.mjs`, ISSUE-1860) in the club's scope with a private
 * queue directory, without blocking the test's event loop, so a test can race it against a request. Ops: `collect`
 * (concurrent `payments.externalCollections.record` calls), `charges` (`payments.chargesOfGroups`), `names`
 * (`groups.activeParticipantNames`) and `stored` (the raw collector columns).
 */
export async function collectorSeamsInProbe<T = Record<string, unknown>>(
  scope: { tenantId: string; organizationId: string },
  input: Record<string, unknown>,
): Promise<T> {
  const queueDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-probe-queue-'))
  try {
    const { stdout, stderr, code } = await new Promise<{ stdout: string; stderr: string; code: number | null }>(
      (resolve) => {
        execFile(
          process.execPath,
          [COLLECTOR_SEAMS_PROBE, JSON.stringify({ ...scope, ...input })],
          {
            cwd: APP_ROOT,
            env: { ...process.env, QUEUE_BASE_DIR: queueDir },
            encoding: 'utf8',
            maxBuffer: 64 * 1024 * 1024,
            timeout: 300_000,
          },
          (error, out, err) => {
            resolve({ stdout: out, stderr: err, code: error ? (error.code as number) : 0 })
          },
        )
      },
    )
    const last = stdout.trimEnd().split(/\r?\n/).pop() ?? ''
    if (code !== 0 || !last.startsWith('{')) {
      throw new Error(`[internal] the collector seams probe exited ${String(code)}: ${stderr}\n${stdout.slice(-4000)}`)
    }
    return JSON.parse(last) as T
  } finally {
    fs.rmSync(queueDir, { recursive: true, force: true })
  }
}

// --- "Accept cash" (#114) ---

export type CashResult = CodedBody & {
  receiptNumber?: string
  amount?: number
  notified?: boolean
  selectedAmount?: number
  payments?: { paymentId: string; chargeId: string; amount: number; chargeStatus: string; remaining: number }[]
}

export async function acceptCash(request: APIRequestContext, token: string, data: Record<string, unknown>) {
  return call<CashResult>(request, 'POST', '/api/payments/cash', token, { data })
}

export type CashPayerItem = {
  payerPersonId: string
  firstName: string
  lastName: string
  wards: { personId: string; firstName: string; lastName: string }[]
  totalDue: number
  chargeCount: number
}

export async function cashPayers(request: APIRequestContext, token: string, query = '') {
  return call<{ items: CashPayerItem[]; total: number }>(request, 'GET', `/api/payments/cash/payers${query}`, token)
}

export type CashChargeItem = { id: string; dueDate: string; remaining: number; overdue: boolean; status: string }

export async function cashCharges(request: APIRequestContext, token: string, payerPersonId: string) {
  return call<{ items: CashChargeItem[]; total: number }>(
    request,
    'GET',
    `/api/payments/cash/charges?payerPersonId=${payerPersonId}`,
    token,
  )
}

export async function cashToday(request: APIRequestContext, token: string) {
  return call<{
    date: string
    items: {
      receiptNumber: string
      payerPersonId: string | null
      amount: number
      reversed: boolean
      /** The receipt's charges' descriptions (REQ-C12, #300). */
      descriptions: string[]
    }[]
    total: number
  }>(request, 'GET', '/api/payments/cash', token)
}

// --- Bank statement import (phase 4 step 7, TEST-042; issue #113) ---

export type BankImportBody = CodedBody & {
  importId?: string
  format?: string
  total?: number
  booked?: number
  suggested?: number
  unmatched?: number
  skipped?: number
  debits?: number
  duplicates?: number
  unreadable?: number[]
  required?: string
  missing?: string
}

/** `POST /api/payments/bank-imports` (multipart `file`, optional `format` and `columnProfile`). */
export async function importStatement(
  request: APIRequestContext,
  token: string,
  text: string,
  fields: Record<string, string> = {},
  name = 'statement.csv',
): Promise<{ status: number; body: BankImportBody | null }> {
  const response = await request.fetch('/api/payments/bank-imports', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    multipart: { file: { name, mimeType: 'text/csv', buffer: Buffer.from(text, 'utf-8') }, ...fields },
    timeout: 60_000,
  })
  let body: BankImportBody | null = null
  try {
    body = (await response.json()) as BankImportBody
  } catch {
    body = null
  }
  return { status: response.status(), body }
}

export type BankTransferItem = {
  id: string
  amount: number
  title: string
  counterpartyName: string | null
  status: string
  payerPersonId: string | null
  payerCode: string | null
  allocation: { chargeId: string; amount: number; description: string | null }[]
  unallocated: number
  matchReason: string
  autoBooked: boolean
  skipReason: string | null
  updatedAt: string
}

export async function bankTransfers(request: APIRequestContext, token: string, query = '') {
  return call<{ items: BankTransferItem[]; total: number; counts: Record<string, number> }>(
    request,
    'GET',
    `/api/payments/bank-transactions?pageSize=100${query}`,
    token,
  )
}

export async function bankDecide(
  request: APIRequestContext,
  token: string,
  id: string,
  action: 'confirm' | 'assign' | 'ignore' | 'restore' | 'undo',
  lock: string | null | undefined,
  data: Record<string, unknown> = {},
) {
  return call<CodedBody & { status?: string; updatedAt?: string; payments?: { chargeId: string; amount: number }[] }>(
    request,
    'POST',
    `/api/payments/bank-transactions/${id}/${action}`,
    token,
    { data, headers: lockHeaders(lock) },
  )
}

export async function bankPayers(request: APIRequestContext, token: string, query = '') {
  return call<{ items: { payerPersonId: string; payerCode: string; totalDue: number }[] }>(
    request,
    'GET',
    `/api/payments/bank-payers${query}`,
    token,
  )
}

export type BankImportItem = {
  id: string
  fileName: string
  total: number
  booked: number
  suggested: number
  unmatched: number
  skipped: number
  importedBy: { firstName: string; lastName: string } | null
  deletable: boolean
  updatedAt: string
}

export async function bankImports(request: APIRequestContext, token: string) {
  return call<{ items: BankImportItem[]; total: number }>(request, 'GET', '/api/payments/bank-imports', token)
}

/** `DELETE /api/payments/bank-imports/{id}` with the import's lock token (payments parity DD-C13, #294). */
export async function deleteBankImport(
  request: APIRequestContext,
  token: string,
  id: string,
  lock: string | null | undefined,
) {
  return call<CodedBody>(request, 'DELETE', `/api/payments/bank-imports/${id}`, token, { headers: lockHeaders(lock) })
}

/** The settings read of B-20 "Coaches and payments" (#302): the offered methods and the read-only connection facts. */
export type PaymentsSettingsBody = CodedBody & {
  coachFeeAccess?: string
  autoBookBankMatches?: boolean
  onlineMethods?: string[]
  onlineConnection?: string
  onlineFeeMode?: string | null
  updatedAt?: string | null
}

/**
 * Plays the technical administrator of DD-C11 (#302): grants the club's platform role the two integration features,
 * stores Stripe credentials with the given publishable key on the platform integration route and enables it. The
 * keys are fakes: nothing calls Stripe.
 */
export async function connectStripe(
  request: APIRequestContext,
  club: Club,
  publishableKey: string,
  adminToken = club.adminToken,
) {
  await setRoleAclFeatures(request, club.superToken, {
    roleId: club.tenant.roleId,
    features: [
      'audit_logs.view_self',
      'audit_logs.undo_self',
      'integrations.manage',
      'integrations.credentials.manage',
    ],
  })
  const route = '/api/integrations/gateway_stripe'
  const current = await call<{ updatedAt?: string | null }>(request, 'GET', `${route}/credentials`, adminToken)
  expect(current.status, JSON.stringify(current.body)).toBe(200)
  const saved = await call(request, 'PUT', `${route}/credentials`, adminToken, {
    data: {
      credentials: {
        publishableKey,
        secretKey: publishableKey.replace('pk_', 'sk_'),
        webhookSecret: 'whsec_vereino_test',
      },
    },
    headers: current.body?.updatedAt ? { [OPTIMISTIC_LOCK_HEADER]: current.body.updatedAt } : {},
  })
  expect(saved.status, JSON.stringify(saved.body)).toBe(200)
  const enabled = await call(request, 'PUT', `${route}/state`, adminToken, { data: { isEnabled: true } })
  expect(enabled.status, JSON.stringify(enabled.body)).toBe(200)
}

// --- Course fees (course fees spec phase 1, #1489) ---

export type CourseIssueResult = CodedBody & {
  generationId?: string
  created?: number
  skipped?: number
  payerMissing?: number
}

/** `POST /api/payments/fees/{id}/course-charges`: issues a course fee's charges on the club's today. */
export async function issueCourseCharges(request: APIRequestContext, token: string, feeId: string) {
  return call<CourseIssueResult>(request, 'POST', `/api/payments/fees/${feeId}/course-charges`, token, { data: {} })
}

export type FeeListItem = {
  id: string
  period: string | null
  amount: number | null
  dueDay: number | null
  validFrom: string | null
  validTo: string | null
  sessionCount?: number | null
  dueOn?: string | null
  lateJoinRule?: string | null
  instalments?: Array<{ dueOn: string; amount: number }> | null
  plannedSessions?: number | null
  updatedAt: string | null
}

/** One fee of the club's list, with the course fields and the planned sessions of a course. */
export async function feeById(request: APIRequestContext, token: string, id: string): Promise<FeeListItem> {
  const result = await call<{ items?: FeeListItem[] }>(request, 'GET', `/api/payments/fees?ids=${id}`, token)
  expect(result.status, `GET /api/payments/fees ${JSON.stringify(result.body)}`).toBe(200)
  const item = result.body?.items?.[0]
  if (!item) throw new Error(`[internal] fee ${id} is not listed`)
  return item
}

/** `PUT /api/payments/settings` with the current lock token. */
export async function putPaymentsSettings(request: APIRequestContext, token: string, data: Record<string, unknown>) {
  const current = await call<{ updatedAt?: string | null }>(request, 'GET', '/api/payments/settings', token)
  expect(current.status, JSON.stringify(current.body)).toBe(200)
  return call<CodedBody & Record<string, unknown>>(request, 'PUT', '/api/payments/settings', token, {
    data,
    headers: current.body?.updatedAt ? { [OPTIMISTIC_LOCK_HEADER]: current.body.updatedAt } : {},
  })
}

export type GenerateDueRun = CodedBody & {
  outcome: { due: boolean; period: string; reason?: string }
  summary: { id: string; period: string; created: number; kind?: string } | null
  courses: { fees: number; issued: number; created: number; failed: number }
  /** The daily re-check of course leaves (#1492). */
  leaves?: { proposed: number; refreshed: number; superseded: number; failed: number }
}

/** One run of the daily `payments.charges.generate_due` job for the club at 06:00 of `day` (club zone). */
export function generateDueOn(club: Club, day: string): GenerateDueRun {
  const result = mercato([
    'payments',
    'run-job',
    '--job',
    'generate-charges',
    '--tenant',
    club.tenant.tenantId,
    '--org',
    club.tenant.organizationId,
    '--now',
    zoneInstant(day, '06:00'),
  ]) as GenerateDueRun | null
  if (!result) throw new Error('[internal] payments run-job generate-charges printed no result')
  return result
}

// --- Course overview (course fees spec phase 3, REQ-CF07; #1491) ---

export type CourseOverviewRowItem = {
  personId: string
  firstName: string | null
  lastName: string | null
  joinedOn: string | null
  lateJoiner: boolean
  leftOn: string | null
  chargeCount: number
  charged: number
  paid: number
  outstanding: number
  status: string
  leave?: CourseLeaveItem | null
}

/** A leaver's settlement as the course overview shows it (course fees spec phase 4, #1492). */
export type CourseLeaveItem = {
  id: string
  status: 'proposed' | 'confirmed' | 'waived'
  leftOn: string
  usedSessions: number
  basisSessions: number
  chargedAmount: number
  paidAmount: number
  owedAmount: number
  refundAmount: number
  settlementAmount: number
  cancelCount: number
  refundOutstanding: number
  updatedAt: string
}

export type CourseOverviewResult = CodedBody & {
  items?: CourseOverviewRowItem[]
  total?: number
  page?: number
  pageSize?: number
  totalPages?: number
  summary?: Record<string, unknown>
}

/** `GET /api/payments/fees/{id}/course-overview` with an optional query (`&filter=late`, …). */
export async function courseOverview(request: APIRequestContext, token: string, feeId: string, query = '') {
  return call<CourseOverviewResult>(
    request,
    'GET',
    `/api/payments/fees/${feeId}/course-overview?pageSize=100${query}`,
    token,
  )
}

// --- Leaving mid-course (course fees spec phase 4, REQ-CF09; #1492) ---

export type CourseLeaveDecision = CodedBody & {
  ok?: boolean
  id?: string
  status?: string
  refundAmount?: number
  cancelledChargeIds?: string[]
  settlementChargeId?: string | null
  updatedAt?: string
}

/** `POST /api/payments/course-leaves/{id}/confirm|waive`. */
export async function decideCourseLeave(
  request: APIRequestContext,
  token: string,
  id: string,
  decision: 'confirm' | 'waive',
  data: Record<string, unknown>,
) {
  return call<CourseLeaveDecision>(request, 'POST', `/api/payments/course-leaves/${id}/${decision}`, token, { data })
}
