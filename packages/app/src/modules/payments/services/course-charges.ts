// The course issue (course fees spec DD-CF07, DD-CF08, *Domain Vocabulary* → Issue day, Course participant, Sessions
// in term; REQ-CF02, REQ-CF03; #1489): its own read and plan, apart from the monthly generation. The inputs of one
// course fee on the issue day — the group's participants on the issue day (and, before the term, on its first day)
// with their join days, the planned sessions of the term and from each join day (`activities.plannedSessionCount`),
// the persons' birth dates, the primary payers, the discount rules valid on the issue day and the fee's live course
// charges — then the plan (`lib/course-plan.ts`) and the write: a generation row of kind `course` and its charges.
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { isActiveAt, type CalendarDate } from '@vereino/core'
import { Charge, ChargeGeneration, DiscountRule, Fee } from '../data/entities'
import type { PlanRule } from '../lib/charge-plan'
import { planCourseCharges, type CourseParticipant, type CoursePlanInput } from '../lib/course-plan'
import { COURSE_SETTLEMENT_LABEL } from '../lib/course-leave'
import { courseInstalmentOf, isCoursePeriodLabel, periodOfDate, type LateJoinRule } from '../lib/payments-rules'
import {
  findPersons,
  membershipsOf,
  plannedSessionCount,
  primaryPayers,
  rosterOn,
  type PaymentsScope,
} from './directory'

/** A fee the course issue can run for on `today`: a live course fee of a group whose term has not ended. */
export function courseIssuable(
  fee: Pick<
    Fee,
    'period' | 'groupId' | 'validTo' | 'sessionCount' | 'dueOn' | 'instalments' | 'lateJoinRule' | 'deletedAt'
  >,
  today: CalendarDate,
): boolean {
  return (
    fee.period === 'course' &&
    !fee.deletedAt &&
    Boolean(fee.groupId) &&
    Boolean(fee.validTo) &&
    today <= (fee.validTo as string) &&
    Boolean(fee.sessionCount) &&
    (Boolean(fee.dueOn) || Boolean(fee.instalments?.length)) &&
    Boolean(fee.lateJoinRule)
  )
}

/**
 * The participants of a course on the issue day: the group's `participant` memberships valid on the issue day or, while
 * the term has not started, on its first day, and overlapping the term; each with the start of that membership (the
 * join day).
 */
async function courseParticipants(
  container: AwilixContainer,
  em: EntityManager,
  scope: PaymentsScope,
  fee: { groupId: string; validFrom: CalendarDate; validTo: CalendarDate },
  issueDay: CalendarDate,
): Promise<Map<string, CalendarDate>> {
  const days = fee.validFrom > issueDay ? [issueDay, fee.validFrom] : [issueDay]
  const foundOn = new Map<string, CalendarDate>()
  for (const day of days) {
    const roster = await rosterOn(container, scope, fee.groupId, day, em)
    for (const entry of roster) {
      if (entry.role === 'participant' && !foundOn.has(entry.personId)) foundOn.set(entry.personId, day)
    }
  }
  if (foundOn.size === 0) return new Map()
  const memberships = await membershipsOf(container, scope, [...foundOn.keys()], { from: days[0], to: fee.validTo }, em)
  const joined = new Map<string, CalendarDate>()
  for (const membership of memberships) {
    const day = foundOn.get(membership.personId)
    if (!day || membership.groupId !== fee.groupId || membership.role !== 'participant') continue
    if (membership.validFrom > day || (membership.validTo !== null && membership.validTo < day)) continue
    // A membership ending before the term starts takes no part in the course.
    if (membership.validTo !== null && membership.validTo < fee.validFrom) continue
    const known = joined.get(membership.personId)
    if (!known || membership.validFrom < known) joined.set(membership.personId, membership.validFrom)
  }
  return joined
}

/** The inputs of one course issue on `issueDay`, read in the issue's transaction. */
export async function loadCourseInputs(
  container: AwilixContainer,
  em: EntityManager,
  scope: PaymentsScope,
  fee: Fee,
  issueDay: CalendarDate,
): Promise<CoursePlanInput> {
  const groupId = fee.groupId as string
  const validTo = fee.validTo as string
  const term = { groupId, validFrom: fee.validFrom, validTo }
  const joined = await courseParticipants(container, em, scope, term, issueDay)

  const sessionsInTerm = await plannedSessionCount(container, scope, { groupId, from: fee.validFrom, to: validTo }, em)
  const sessionsFrom = new Map<CalendarDate, number>()
  for (const day of new Set(joined.values())) {
    if (day <= fee.validFrom) continue
    sessionsFrom.set(day, await plannedSessionCount(container, scope, { groupId, from: day, to: validTo }, em))
  }
  const participants: CourseParticipant[] = [...joined].map(([personId, joinedOn]) => ({
    personId,
    joinedOn,
    sessionsLeft: sessionsFrom.get(joinedOn) ?? sessionsInTerm,
  }))

  const personIds = participants.map((participant) => participant.personId)
  const persons = await findPersons(container, scope, personIds, em)
  const payers = await primaryPayers(container, scope, personIds, issueDay, em)

  const allRules = await em.find(DiscountRule, { ...scope, deletedAt: null }, { orderBy: { name: 'asc', id: 'asc' } })
  const rules: PlanRule[] = allRules
    .filter((rule) => isActiveAt({ validFrom: rule.validFrom, validTo: rule.validTo ?? null }, issueDay))
    .map((rule) => ({
      id: rule.id,
      name: rule.name,
      kind: rule.kind,
      percent: rule.percent ?? null,
      amount: rule.amount ?? null,
      conditions: rule.conditions,
    }))

  const existing = await em.find(
    Charge,
    {
      ...scope,
      sourceType: 'fee',
      sourceId: fee.id,
      periodLabel: { $like: 'course%' },
      status: { $ne: 'cancelled' },
      deletedAt: null,
    },
    { fields: ['id', 'personId', 'payerPersonId', 'periodLabel'] },
  )

  return {
    issueDay,
    fee: {
      id: fee.id,
      name: fee.name,
      amount: fee.amount,
      validFrom: fee.validFrom,
      validTo,
      dueOn: fee.dueOn ?? null,
      instalments: fee.instalments?.length ? fee.instalments : null,
      lateJoinRule: fee.lateJoinRule as LateJoinRule,
      sessionsInTerm,
    },
    participants,
    birthDates: new Map(personIds.map((id) => [id, persons.get(id)?.birthDate ?? null])),
    primaryPayers: payers,
    rules,
    existing: existing.map((charge) => ({
      personId: charge.personId as string,
      payerPersonId: charge.payerPersonId ?? null,
      periodLabel: charge.periodLabel as string,
    })),
  }
}

/**
 * Plans and writes one course issue of `fee` on `issueDay` — the `course` generation row and its charges — with the
 * caller's transactional `em`, under the club's generation lock the caller already holds. The daily pass passes
 * `automatic`: a plan that creates nothing writes nothing (the next day looks again).
 */
export async function writeCourseIssue(
  container: AwilixContainer,
  em: EntityManager,
  input: { id: string; scope: PaymentsScope; fee: Fee; issueDay: CalendarDate; automatic?: boolean },
): Promise<{ generation: ChargeGeneration | null; charges: Charge[] }> {
  const { id, scope, fee, issueDay } = input
  const plan = planCourseCharges(await loadCourseInputs(container, em, scope, fee, issueDay))
  if (input.automatic && plan.charges.length === 0) return { generation: null, charges: [] }
  const generation = em.create(ChargeGeneration, {
    id,
    ...scope,
    kind: 'course',
    feeId: fee.id,
    period: periodOfDate(issueDay),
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
      sourceId: fee.id,
      personId: planned.personId,
      payerPersonId: planned.payerPersonId,
      payerMissing: planned.payerMissing,
      periodLabel: planned.periodLabel,
      description: planned.description,
      amount: planned.amount,
      discountAmount: planned.discountAmount,
      discountRuleId: planned.discountRuleId,
      dueDate: planned.dueDate,
      courseBasis: planned.courseBasis,
      generationId: id,
    }),
  )
  em.persist(charges)
  await em.flush()
  return { generation, charges }
}

/** The live course fees of the club whose term has not ended on `today` (the daily course pass). */
export async function issuableCourseFees(em: EntityManager, scope: PaymentsScope, today: CalendarDate): Promise<Fee[]> {
  const fees = await em.find(
    Fee,
    { ...scope, period: 'course', deletedAt: null, validTo: { $gte: today } },
    { orderBy: { validFrom: 'asc', id: 'asc' } },
  )
  return fees.filter((fee) => courseIssuable(fee, today))
}

/**
 * The course of a course charge as the charge lists show it (course fees spec *API* → charge `course`, REQ-CF04;
 * #1489): the fee's name, its sessions and term, and the instalment `i` of `k` (#1491; null for a single payment).
 */
export type ChargeCourse = {
  feeName: string
  sessionCount: number
  startsOn: CalendarDate
  endsOn: CalendarDate
  instalment: number | null
  instalmentCount: number | null
  /** The settlement charge of a leaver (`course-settlement`, #1492): the lists name it a settlement. */
  settlement: boolean
}

/** The course of each course charge among `charges`, by charge id (a deleted course fee still names its course). */
export async function courseOfCharges(
  container: AwilixContainer,
  scope: PaymentsScope,
  charges: ReadonlyArray<{
    id: string
    sourceType?: string | null
    sourceId?: string | null
    periodLabel?: string | null
  }>,
): Promise<Map<string, ChargeCourse>> {
  const course = charges.filter(
    (charge) => charge.sourceType === 'fee' && charge.sourceId && isCoursePeriodLabel(charge.periodLabel),
  )
  if (course.length === 0) return new Map()
  const fees = await container
    .resolve<EntityManager>('em')
    .fork()
    .find(
      Fee,
      { ...scope, id: { $in: [...new Set(course.map((charge) => charge.sourceId as string))] }, period: 'course' },
      { fields: ['id', 'name', 'sessionCount', 'validFrom', 'validTo', 'instalments'] },
    )
  const byId = new Map(fees.map((fee) => [fee.id, fee]))
  const result = new Map<string, ChargeCourse>()
  for (const charge of course) {
    const fee = byId.get(charge.sourceId as string)
    if (!fee || !fee.validTo || !fee.sessionCount) continue
    // An instalment charge names its instalment and the course's count (#1491); a single payment names neither.
    const instalment = courseInstalmentOf(charge.periodLabel)
    result.set(charge.id, {
      feeName: fee.name,
      sessionCount: fee.sessionCount,
      startsOn: fee.validFrom,
      endsOn: fee.validTo,
      instalment,
      instalmentCount: instalment !== null ? Math.max(fee.instalments?.length ?? 0, instalment) : null,
      settlement: charge.periodLabel === COURSE_SETTLEMENT_LABEL,
    })
  }
  return result
}

/**
 * The planned sessions of each course fee's group in its term, by fee id (the fee list and form warn when there are
 * fewer than the course's sessions; #1489).
 */
export async function plannedSessionsOfCourses(
  container: AwilixContainer,
  scope: PaymentsScope,
  fees: ReadonlyArray<{ id: string; groupId: string; validFrom: CalendarDate; validTo: CalendarDate }>,
): Promise<Map<string, number>> {
  const result = new Map<string, number>()
  if (fees.length === 0) return result
  const em = container.resolve<EntityManager>('em').fork()
  for (const fee of fees) {
    result.set(
      fee.id,
      await plannedSessionCount(container, scope, { groupId: fee.groupId, from: fee.validFrom, to: fee.validTo }, em),
    )
  }
  return result
}
