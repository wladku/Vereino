// The inputs of a period generation (payments spec *Domain Vocabulary* → Charge, Payer, Sibling discount; issue #108):
// the fees and discount rules valid in the period, each fee's participants (its group's roster, or its activity's
// group roster, on the reference day), the sessions of per-session fees, the persons' birth dates, the primary payers
// and the live charges that already exist. Read in the generation's transaction; the plan itself is pure
// (`lib/charge-plan.ts`).
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { addCalendarDays, zonedInstant, type CalendarDate } from '@vereino/core'
import { Charge, ChargeGeneration, DiscountRule, Fee } from '../data/entities'
import { planCharges, type PlanInput, type PlanRule } from '../lib/charge-plan'
import {
  ONE_OFF_PERIOD_LABEL,
  activeInPeriod,
  automaticGenerationRecorded,
  countSessions,
  periodWindow,
  referenceDate,
} from '../lib/payments-rules'
import { findActivities, findPersons, listOccurrences, primaryPayers, rosterOn, type PaymentsScope } from './directory'

export async function loadGenerationInputs(
  container: AwilixContainer,
  em: EntityManager,
  scope: PaymentsScope,
  period: string,
  clock: { today: CalendarDate; timeZone: string },
): Promise<PlanInput> {
  const refDate = referenceDate(period, clock.today)
  const allFees = await em.find(Fee, { ...scope, deletedAt: null }, { orderBy: { name: 'asc', id: 'asc' } })
  // Course fees have their own issue (course fees spec DD-CF08, #1489): the monthly path never plans them.
  const fees = allFees.filter(
    (fee) =>
      fee.period !== 'course' && activeInPeriod({ validFrom: fee.validFrom, validTo: fee.validTo ?? null }, period),
  )

  // The group each fee bills: its own, or its activity's.
  const activityIds = fees.flatMap((fee) => (fee.activityId ? [fee.activityId] : []))
  const activities = await findActivities(container, scope, activityIds, em)
  const groupOf = new Map<string, string>()
  for (const fee of fees) {
    const groupId = fee.groupId ?? (fee.activityId ? activities.get(fee.activityId)?.groupId : undefined)
    if (groupId) groupOf.set(fee.id, groupId)
  }

  const rosters = new Map<string, string[]>()
  for (const groupId of new Set(groupOf.values())) {
    const roster = await rosterOn(container, scope, groupId, refDate, em)
    rosters.set(
      groupId,
      roster.filter((entry) => entry.role === 'participant').map((entry) => entry.personId),
    )
  }
  const participants = new Map<string, string[]>()
  for (const [feeId, groupId] of groupOf) participants.set(feeId, rosters.get(groupId) ?? [])

  // Per-session fees: the sessions of the period in the club zone.
  const perSession = fees.filter((fee) => fee.period === 'per_occurrence' && groupOf.has(fee.id))
  const window = periodWindow(period)
  const sessions = await listOccurrences(
    container,
    scope,
    [...new Set(perSession.map((fee) => groupOf.get(fee.id) as string))],
    {
      from: zonedInstant(window.from, '00:00', clock.timeZone),
      to: zonedInstant(addCalendarDays(window.to, 1), '00:00', clock.timeZone),
    },
    em,
  )

  const personIds = [...new Set([...participants.values()].flat())]
  const persons = await findPersons(container, scope, personIds, em)
  const payers = await primaryPayers(container, scope, personIds, refDate, em)
  const birthDates = new Map(personIds.map((id) => [id, persons.get(id)?.birthDate ?? null]))

  const allRules = await em.find(DiscountRule, { ...scope, deletedAt: null }, { orderBy: { name: 'asc', id: 'asc' } })
  const rules: PlanRule[] = allRules
    .filter((rule) => activeInPeriod({ validFrom: rule.validFrom, validTo: rule.validTo ?? null }, period))
    .map((rule) => ({
      id: rule.id,
      name: rule.name,
      kind: rule.kind,
      percent: rule.percent ?? null,
      amount: rule.amount ?? null,
      conditions: rule.conditions,
    }))

  const existing =
    fees.length === 0
      ? []
      : await em.find(
          Charge,
          {
            ...scope,
            sourceType: 'fee',
            sourceId: { $in: fees.map((fee) => fee.id) },
            periodLabel: { $in: [period, ONE_OFF_PERIOD_LABEL] },
            status: { $ne: 'cancelled' },
            deletedAt: null,
          },
          { fields: ['id', 'sourceId', 'personId', 'payerPersonId'] },
        )

  return {
    period,
    referenceDate: refDate,
    fees: fees.map((fee) => ({
      id: fee.id,
      name: fee.name,
      amount: fee.amount,
      period: fee.period,
      dueDay: fee.dueDay,
      ...(fee.period === 'per_occurrence' ? { sessionCount: countSessions(sessions, fee) } : {}),
    })),
    participants,
    birthDates,
    primaryPayers: payers,
    rules,
    existing: existing.map((charge) => ({
      feeId: charge.sourceId as string,
      personId: charge.personId as string,
      payerPersonId: charge.payerPersonId ?? null,
    })),
  }
}

/**
 * Plans and writes one generation of `period` — the run row and its charges — with the caller's transactional `em`,
 * under the club's advisory lock the caller already holds. A plan with a fee over the per-session limit writes nothing
 * and returns those fees. Shared by the manual `payments.charges.generate`, the daily `payments.charges.generate_due`
 * and the pilot club seed (#968); the daily one passes `automatic`, and its plan with nothing to create or skip writes
 * nothing either (#666).
 */
export async function writeGeneration(
  container: AwilixContainer,
  em: EntityManager,
  input: {
    id: string
    scope: PaymentsScope
    period: string
    clock: { today: CalendarDate; timeZone: string }
    automatic?: boolean
  },
): Promise<{ generation: ChargeGeneration | null; charges: Charge[]; overLimitFees: string[] }> {
  const { id, scope, period, clock } = input
  const plan = planCharges(await loadGenerationInputs(container, em, scope, period, clock))
  if (plan.overLimitFees.length > 0) return { generation: null, charges: [], overLimitFees: plan.overLimitFees }
  if (input.automatic && !automaticGenerationRecorded({ created: plan.charges.length, skipped: plan.skipped })) {
    return { generation: null, charges: [], overLimitFees: [] }
  }
  const generation = em.create(ChargeGeneration, {
    id,
    ...scope,
    period,
    createdCount: plan.charges.length,
    skippedCount: plan.skipped,
    payerMissingCount: plan.payerMissing,
  })
  em.persist(generation)
  const charges = plan.charges.map((planned) =>
    em.create(Charge, {
      id: randomUUID(),
      ...scope,
      sourceType: 'fee',
      sourceId: planned.feeId,
      personId: planned.personId,
      payerPersonId: planned.payerPersonId,
      payerMissing: planned.payerMissing,
      periodLabel: planned.periodLabel,
      description: planned.description,
      amount: planned.amount,
      discountAmount: planned.discountAmount,
      discountRuleId: planned.discountRuleId,
      dueDate: planned.dueDate,
      generationId: id,
    }),
  )
  em.persist(charges)
  await em.flush()
  return { generation, charges, overLimitFees: [] }
}

// --- The generation list (#403) ---

export type ChargeGenerationItem = {
  id: string
  period: string
  /** A month's generation, or one course fee's issue (course fees spec DD-CF08, #1489). */
  kind: 'period' | 'course'
  feeId: string | null
  feeName: string | null
  /** The term of that course fee (`validFrom`–`validTo`); null for a month's run (#1513). */
  courseStartsOn: string | null
  courseEndsOn: string | null
  created: number
  skipped: number
  payerMissing: number
  /** The run's charges still `open`: what an undo would cancel now (0 once undone). */
  open: number
  /** The charges the undo cancelled; null while the run is not undone. */
  cancelled: number | null
  undoneAt: string | null
  createdAt: string
  updatedAt: string
}

/** The club's generations, newest first, each with the count of its charges an undo would still cancel. */
export async function listGenerations(
  container: AwilixContainer,
  scope: PaymentsScope,
  query: { page: number; pageSize: number },
): Promise<{ items: ChargeGenerationItem[]; total: number }> {
  const em = container.resolve<EntityManager>('em').fork()
  const [rows, total] = await em.findAndCount(
    ChargeGeneration,
    { ...scope, deletedAt: null },
    { orderBy: { createdAt: 'desc', id: 'desc' }, limit: query.pageSize, offset: (query.page - 1) * query.pageSize },
  )
  const live = rows.filter((row) => !row.undoneAt).map((row) => row.id)
  const openCharges = live.length
    ? await em.find(
        Charge,
        { ...scope, generationId: { $in: live }, status: 'open', deletedAt: null },
        { fields: ['id', 'generationId'] },
      )
    : []
  const openOf = new Map<string, number>()
  for (const charge of openCharges) {
    const key = charge.generationId as string
    openOf.set(key, (openOf.get(key) ?? 0) + 1)
  }
  const feeIds = [...new Set(rows.flatMap((row) => (row.feeId ? [row.feeId] : [])))]
  // A deleted course fee still names its runs.
  const fees = feeIds.length
    ? await em.find(Fee, { ...scope, id: { $in: feeIds } }, { fields: ['id', 'name', 'validFrom', 'validTo'] })
    : []
  const feeOf = new Map(fees.map((fee) => [fee.id, fee]))
  return {
    total,
    items: rows.map((row) => {
      const fee = row.feeId ? feeOf.get(row.feeId) : undefined
      return {
        id: row.id,
        period: row.period,
        kind: row.kind,
        feeId: row.feeId ?? null,
        feeName: fee?.name ?? null,
        courseStartsOn: row.kind === 'course' && fee ? fee.validFrom : null,
        courseEndsOn: row.kind === 'course' && fee?.validTo ? fee.validTo : null,
        created: row.createdCount,
        skipped: row.skippedCount,
        payerMissing: row.payerMissingCount,
        open: openOf.get(row.id) ?? 0,
        cancelled: row.undoneAt ? (row.cancelledCount ?? 0) : null,
        undoneAt: row.undoneAt ? row.undoneAt.toISOString() : null,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      }
    }),
  }
}
