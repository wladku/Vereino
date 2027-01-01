// Raw SQL of `payments` (engineering standards S5.8: raw SQL lives in a module's data/queries.ts and takes the
// organization explicitly).
import type { EntityManager } from '@mikro-orm/postgresql'
import { DEFAULT_ONLINE_METHODS } from '../lib/online-payment'

/**
 * Creates the organization's payment settings row with the column defaults, and the offered online methods
 * `DEFAULT_ONLINE_METHODS` (#2187; the column default is still migration C's `{card}`), when it does not exist yet; a
 * no-op otherwise (`on conflict` on the unique `organization_id`). Runs inside the caller's write transaction.
 */
export async function ensurePaymentsSettingsRow(
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
): Promise<void> {
  await em.execute(
    `insert into payments_settings (id, tenant_id, organization_id, online_methods, created_at, updated_at)
     values (gen_random_uuid(), ?, ?, ?::text[], now(), now())
     on conflict (organization_id) do nothing`,
    [scope.tenantId, scope.organizationId, `{${DEFAULT_ONLINE_METHODS.join(',')}}`],
  )
}

/**
 * The class name of migration B of the payments parity spec (#301). Its row in `mikro_orm_migrations_payments` dates
 * the arrival of the automatic generation: the first automatic month is the next one (DD-C08, Q-C07).
 */
export const AUTOMATIC_GENERATION_MIGRATION = 'Migration20261118201338'

/**
 * When migration B was applied, or null when neither it nor a later migration is recorded. One deployment-wide row,
 * not tenant data. The lookup takes the earliest migration whose name sorts at or after migration B's (names start
 * with their creation timestamp; `collate "C"` compares them byte by byte): on a deployment that applied migration B
 * that is migration B itself, the stored name possibly carrying the module suffix of the file; after a greenfield
 * rebuild, whose regenerated migrations all carry later names and already contain migration B's columns, it is the
 * first of them, so the automatic generation starts the month after the module was installed instead of never (#405).
 */
export async function automaticGenerationSince(em: EntityManager): Promise<Date | null> {
  const rows = await em.execute<{ executed_at: Date | string | null }[]>(
    `select executed_at from mikro_orm_migrations_payments
      where name collate "C" >= ? order by executed_at asc limit 1`,
    [AUTOMATIC_GENERATION_MIGRATION],
  )
  const value = rows[0]?.executed_at
  return value ? new Date(value) : null
}

/** The advisory-lock key of one club's charge generation (also taken by its undo). */
export function generationLockKey(organizationId: string): string {
  return `payments.charges.generate:${organizationId}`
}

/**
 * Tries to take the club's charge-generation lock until the caller's transaction ends; false when another
 * generation (or its undo) of the club holds it — the caller answers 409 `generation_in_progress` instead of waiting.
 */
export async function tryLockGeneration(em: EntityManager, organizationId: string): Promise<boolean> {
  const rows = await em.execute<{ locked: boolean }[]>(
    'select pg_try_advisory_xact_lock(hashtextextended(?, 0)) as locked',
    [generationLockKey(organizationId)],
  )
  return rows[0]?.locked ?? false
}

/**
 * The charges of the organization with a live payment of `method` that no reversing entry cancelled (the B-21 "Cash
 * payments" perspective, #109). Distinct charge ids; a club has at most a few thousand charges a year.
 */
export async function chargeIdsWithPayment(
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
  method: string,
): Promise<string[]> {
  const rows = await em.execute<{ charge_id: string }[]>(
    `select distinct p.charge_id
       from payments_payments p
      where p.tenant_id = ? and p.organization_id = ? and p.method = ? and p.deleted_at is null
        and p.reverses_payment_id is null and p.is_overpayment = false
        and not exists (
          select 1 from payments_payments r
           where r.reverses_payment_id = p.id and r.organization_id = p.organization_id and r.deleted_at is null
        )`,
    [scope.tenantId, scope.organizationId, method],
  )
  return rows.map((row) => row.charge_id)
}

/**
 * The paid course charges a confirmed leave settlement kept (course fees spec REQ-CF09; #1492): the leaver's live
 * course charges of the fee other than the settlement's own, while the settlement's refund exceeds what was refunded
 * on them since the decision (negative payments: reversing entries and online refunds). Binds tenant, organization.
 */
const COURSE_LEAVE_TO_REFUND_SQL = `select c.id as charge_id
       from payments_course_leaves l
       join payments_charges c
         on c.organization_id = l.organization_id and c.source_type = 'fee' and c.source_id = l.fee_id
        and c.person_id = l.person_id and c.period_label like 'course%' and c.period_label <> 'course-settlement'
        and c.status in ('paid', 'partially_paid') and c.deleted_at is null
      where l.tenant_id = ? and l.organization_id = ? and l.status = 'confirmed' and l.deleted_at is null
        and l.refund_amount > coalesce((
          select -sum(p.amount) from payments_payments p
            join payments_charges k on k.id = p.charge_id and k.organization_id = p.organization_id
           where p.organization_id = l.organization_id and p.amount < 0 and p.deleted_at is null
             and p.created_at >= l.decided_at and k.source_type = 'fee' and k.source_id = l.fee_id
             and k.person_id = l.person_id and k.period_label like 'course%'
        ), 0)`

/**
 * The course charges each confirmed settlement among `leaveIds` (null: every confirmed settlement of the club) kept —
 * the leaver's live course charges of the fee, the settlement's own charge left out: the charges its refund is paid
 * back from, and which the settlement stands for, so they are never reminded (#1492).
 */
export async function chargeIdsOfConfirmedLeaves(
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
  leaveIds: readonly string[] | null,
): Promise<string[]> {
  if (leaveIds !== null && leaveIds.length === 0) return []
  const rows = await em.execute<{ id: string }[]>(
    `select c.id from payments_course_leaves l
       join payments_charges c
         on c.organization_id = l.organization_id and c.source_type = 'fee' and c.source_id = l.fee_id
        and c.person_id = l.person_id and c.period_label like 'course%' and c.period_label <> 'course-settlement'
        and c.status <> 'cancelled' and c.deleted_at is null
      where l.tenant_id = ? and l.organization_id = ? and l.status = 'confirmed' and l.deleted_at is null
        and (?::uuid[] is null or l.id = any(?::uuid[]))`,
    [
      scope.tenantId,
      scope.organizationId,
      leaveIds === null ? null : `{${leaveIds.join(',')}}`,
      leaveIds === null ? null : `{${leaveIds.join(',')}}`,
    ],
  )
  return rows.map((row) => row.id)
}

/**
 * Those of `chargeIds` a confirmed leave settlement kept (course fees spec REQ-CF09; #1492): the settlement stands for
 * what remains on them, so the payer's list, Today tile and checkout never ask for it again — as the course overview
 * and the overdue reminders already treat them. Binds tenant and organization.
 */
export async function settledCourseChargeIds(
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
  chargeIds: readonly string[],
): Promise<Set<string>> {
  if (chargeIds.length === 0) return new Set()
  const rows = await em.execute<{ id: string }[]>(
    `select c.id from payments_charges c
       join payments_course_leaves l
         on l.organization_id = c.organization_id and l.fee_id = c.source_id and l.person_id = c.person_id
        and l.status = 'confirmed' and l.deleted_at is null
      where c.tenant_id = ? and c.organization_id = ? and c.id = any(?::uuid[]) and c.source_type = 'fee'
        and c.period_label like 'course%' and c.period_label <> 'course-settlement' and c.deleted_at is null`,
    [scope.tenantId, scope.organizationId, `{${chargeIds.join(',')}}`],
  )
  return new Set(rows.map((row) => row.id))
}

/**
 * The live charges of the organization holding an online overpayment "to refund" (Q-049) that its refunds have not
 * covered yet (the B-21 "To refund" perspective and `meta.toRefundCount`, payments parity DD-C10, #296). Distinct
 * charge ids; overpayments are rare. Since #1492 also the course charges a confirmed leave settlement still has to refund
 * from.
 */
export async function chargeIdsToRefund(
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
): Promise<string[]> {
  const rows = await em.execute<{ charge_id: string }[]>(
    `select distinct p.charge_id
       from payments_payments p
       join payments_charges c
         on c.id = p.charge_id and c.organization_id = p.organization_id and c.deleted_at is null
      where p.tenant_id = ? and p.organization_id = ? and p.method = 'online' and p.is_overpayment = true
        and p.reverses_payment_id is null and p.deleted_at is null
        and p.amount + coalesce((
          select sum(r.amount) from payments_payments r
           where r.reverses_payment_id = p.id and r.organization_id = p.organization_id and r.deleted_at is null
        ), 0) > 0
     union
     ${COURSE_LEAVE_TO_REFUND_SQL}`,
    [scope.tenantId, scope.organizationId, scope.tenantId, scope.organizationId],
  )
  return rows.map((row) => row.charge_id)
}

/**
 * Takes the club's receipt-numbering lock until the caller's transaction ends ("Accept cash", #114): two acceptances
 * of one club wait for each other, so the month's highest number read after the lock is never issued twice.
 */
export async function lockReceiptNumbering(em: EntityManager, organizationId: string): Promise<void> {
  await em.execute('select pg_advisory_xact_lock(hashtextextended(?, 0))', [`payments.cash.receipt:${organizationId}`])
}

/**
 * The club's highest receipt number starting with `prefix` (`KP/2026/11/`), or null. Read under
 * `lockReceiptNumbering`; numbers past 999 are longer, so length orders before text.
 */
export async function lastReceiptNumber(
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
  prefix: string,
): Promise<string | null> {
  const rows = await em.execute<{ receipt_number: string }[]>(
    `select receipt_number
       from payments_payments
      where tenant_id = ? and organization_id = ? and receipt_number like ?
      order by length(receipt_number) desc, receipt_number desc
      limit 1`,
    [scope.tenantId, scope.organizationId, `${prefix}%`],
  )
  return rows[0]?.receipt_number ?? null
}

/**
 * Takes the club's handover-numbering lock until the caller's transaction ends (B-33, #118): two handovers of one club
 * wait for each other, so the month's highest `RG` number read after the lock is never issued twice.
 */
export async function lockHandoverNumbering(em: EntityManager, organizationId: string): Promise<void> {
  await em.execute('select pg_advisory_xact_lock(hashtextextended(?, 0))', [`payments.cash.handover:${organizationId}`])
}

/** The club's highest handover number starting with `prefix` (`RG/2026/11/`), or null; read under the lock. */
export async function lastHandoverNumber(
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
  prefix: string,
): Promise<string | null> {
  const rows = await em.execute<{ number: string }[]>(
    `select number
       from payments_cash_handovers
      where tenant_id = ? and organization_id = ? and number like ?
      order by length(number) desc, number desc
      limit 1`,
    [scope.tenantId, scope.organizationId, `${prefix}%`],
  )
  return rows[0]?.number ?? null
}

/**
 * Closes the club's `open` campaigns whose orders deadline is before `today` (the `payments:close-order-campaigns`
 * sweep, #115) in one conditional UPDATE, so a campaign the administrator closed meanwhile is not touched twice.
 * Returns the ids it closed.
 */
export async function closeExpiredCampaigns(
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
  today: string,
): Promise<string[]> {
  const rows = await em.execute<{ id: string }[]>(
    `update payments_order_campaigns
        set status = 'closed', updated_at = now()
      where tenant_id = ? and organization_id = ? and status = 'open' and closes_on < ? and deleted_at is null
      returning id`,
    [scope.tenantId, scope.organizationId, today],
  )
  return rows.map((row) => row.id)
}

/**
 * Takes the club's statement lock until the caller's transaction ends (#113): an import and every decision on a
 * transfer (Confirm, Assign, Undo) wait for each other, so two of them never spread one transfer — or one charge's
 * remaining amount — twice.
 */
export async function lockBankStatements(em: EntityManager, organizationId: string): Promise<void> {
  await em.execute('select pg_advisory_xact_lock(hashtextextended(?, 0))', [`payments.bank:${organizationId}`])
}

/**
 * Every live charge of the club with the net sum of its live payments (reversing entries included, overpayments to
 * refund excluded — they never count towards a charge), in one statement, so the totals are one snapshot. Read by the
 * nightly invariant check `payments:verify-invariants` (REQ-043, #531).
 */
export async function chargeLedgerTotals(
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
): Promise<{ id: string; status: string; amount: number; discountAmount: number; paid: number }[]> {
  const rows = await em.execute<
    { id: string; status: string; amount: number | string; discount_amount: number | string; paid: number | string }[]
  >(
    `select c.id, c.status, c.amount, c.discount_amount, coalesce(sum(p.amount), 0) as paid
       from payments_charges c
       left join payments_payments p
         on p.charge_id = c.id and p.tenant_id = c.tenant_id and p.organization_id = c.organization_id
        and p.is_overpayment = false and p.deleted_at is null
      where c.tenant_id = ? and c.organization_id = ? and c.deleted_at is null
      group by c.id, c.status, c.amount, c.discount_amount
      order by c.id`,
    [scope.tenantId, scope.organizationId],
  )
  return rows.map((row) => ({
    id: row.id,
    status: row.status,
    amount: Number(row.amount),
    discountAmount: Number(row.discount_amount),
    paid: Number(row.paid),
  }))
}

/**
 * Every issue of a `KP` receipt number of the club: one row per number, day and acceptance (the payments of one
 * acceptance share the number, the day and the creation instant). Soft-deleted rows count: a number once issued stays
 * taken, as `lastReceiptNumber` reads it.
 */
export async function receiptNumberIssues(
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
): Promise<{ number: string; issuedOn: string; issueKey: string }[]> {
  const rows = await em.execute<{ number: string; issued_on: string; issue_key: string }[]>(
    `select distinct receipt_number as number, to_char(paid_on, 'YYYY-MM-DD') as issued_on,
            to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') as issue_key
       from payments_payments
      where tenant_id = ? and organization_id = ? and receipt_number is not null
      order by 1, 3`,
    [scope.tenantId, scope.organizationId],
  )
  return rows.map((row) => ({ number: row.number, issuedOn: row.issued_on, issueKey: row.issue_key }))
}

/** Every `RG` handover number of the club with its id (deleted ones included: the number stays taken). */
export async function handoverNumbers(
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
): Promise<{ id: string; number: string }[]> {
  return em.execute<{ id: string; number: string }[]>(
    `select id, number from payments_cash_handovers
      where tenant_id = ? and organization_id = ?
      order by number`,
    [scope.tenantId, scope.organizationId],
  )
}
