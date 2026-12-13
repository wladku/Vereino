// Shared pieces of the `payments` routes: the grant kinds every read allows, list-item serializers, the name
// enrichment of the lists and OpenAPI schemas. Fees, discounts, settings and charges are club-wide records the club
// administrator and the treasurer (payments spec DD-33, #245) read; `scopeWhere` with `treasurer` or `club_admin` and no
// columns admits every row of the club to them and none to anyone else.
import { z } from 'zod'
import type { CrudCtx } from '@open-mercato/shared/lib/crud/factory'
import type { GrantKind, ScopeColumnMap } from '@vereino/core'
import type { CampaignKpis } from '../lib/order-campaigns'
import { findActivities, findGroups, findPersons, type PaymentsScope } from '../services/directory'
import { plannedSessionsOfCourses, type ChargeCourse } from '../services/course-charges'
import { campaignNames, campaignsKpis } from '../services/order-campaigns'

export const PAYMENTS_READ_KINDS: readonly GrantKind[] = ['treasurer', 'club_admin']
export const CLUB_WIDE_COLUMNS: ScopeColumnMap = {}

/** Query-engine entity ids (`<module>:<snake_case class>`). */
export const FEE_ENTITY_ID = 'payments:fee'
export const DISCOUNT_RULE_ENTITY_ID = 'payments:discount_rule'
export const CHARGE_ENTITY_ID = 'payments:charge'

type Row = Record<string, unknown>

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null)
const int = (value: unknown): number | null => {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN
  return Number.isFinite(parsed) ? parsed : null
}
const bool = (value: unknown): boolean => value === true || value === 't' || value === 'true'

function iso(value: unknown): string | null {
  let date: Date | null = null
  if (value instanceof Date) date = value
  else if (typeof value === 'string' || typeof value === 'number') date = new Date(value)
  return date && !Number.isNaN(date.getTime()) ? date.toISOString() : null
}

/** A calendar date column (`date`) as `YYYY-MM-DD`; the driver may hand back a string or a Date at midnight UTC. */
function calendarDate(value: unknown): string | null {
  if (typeof value === 'string') return value.slice(0, 10)
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10)
  return null
}

function json(value: unknown): Record<string, unknown> {
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as Record<string, unknown>
    } catch {
      return {}
    }
  }
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

/** The trusted scope of a list request, or null. */
export function listScope(ctx: CrudCtx): PaymentsScope | null {
  const tenantId = ctx.auth?.tenantId
  const organizationId = ctx.selectedOrganizationId ?? ctx.auth?.orgId
  return tenantId && organizationId ? { tenantId, organizationId } : null
}

// --- Fees ---

/** A course fee's instalments as stored (`jsonb`; #1491): the well-formed `{ dueOn, amount }` entries, or null. */
function instalmentsOf(value: unknown): Array<{ dueOn: string; amount: number }> | null {
  const list: unknown = typeof value === 'string' ? safeParse(value) : value
  if (!Array.isArray(list)) return null
  const parts = list.flatMap((entry: unknown) => {
    const part = json(entry)
    const dueOn = text(part.dueOn)
    const amount = int(part.amount)
    return dueOn && amount !== null ? [{ dueOn, amount }] : []
  })
  return parts.length > 0 ? parts : null
}

function safeParse(value: string): unknown {
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

export function feeListItem(row: Row) {
  return {
    id: String(row.id),
    name: text(row.name),
    amount: int(row.amount),
    period: text(row.period),
    groupId: text(row.group_id),
    activityId: text(row.activity_id),
    dueDay: int(row.due_day),
    validFrom: calendarDate(row.valid_from),
    validTo: calendarDate(row.valid_to),
    sessionCount: int(row.session_count),
    dueOn: calendarDate(row.due_on),
    lateJoinRule: text(row.late_join_rule),
    instalments: instalmentsOf(row.instalments),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  }
}

export type FeeListItem = ReturnType<typeof feeListItem> & {
  targetName?: string | null
  plannedSessions?: number | null
}

/**
 * Adds the name of each fee's group or activity, and for a course fee the planned sessions of its group in the term
 * (`activities.plannedSessionCount`; the form warns when there are fewer than the course's sessions; #1489).
 */
export async function attachFeeTargets(payload: { items?: unknown[] }, ctx: CrudCtx): Promise<void> {
  const items = (payload.items ?? []) as FeeListItem[]
  const scope = listScope(ctx)
  if (items.length === 0 || !scope) return
  const groupIds = items.flatMap((item) => (item.groupId ? [item.groupId] : []))
  const activityIds = items.flatMap((item) => (item.activityId ? [item.activityId] : []))
  const [groups, activities] = await Promise.all([
    findGroups(ctx.container, scope, groupIds),
    findActivities(ctx.container, scope, activityIds),
  ])
  for (const item of items) {
    item.targetName = item.groupId
      ? (groups.get(item.groupId)?.name ?? null)
      : item.activityId
        ? (activities.get(item.activityId)?.name ?? null)
        : null
  }
  const planned = await plannedSessionsOfCourses(
    ctx.container,
    scope,
    items.flatMap((item) =>
      item.period === 'course' && item.groupId && item.validFrom && item.validTo
        ? [{ id: item.id, groupId: item.groupId, validFrom: item.validFrom, validTo: item.validTo }]
        : [],
    ),
  )
  for (const item of items) if (planned.has(item.id)) item.plannedSessions = planned.get(item.id)
}

export const feeListItemSchema = z.object({
  id: z.uuid(),
  name: z.string().nullable(),
  amount: z.number().int().nullable().describe('Grosz'),
  period: z.string().nullable(),
  groupId: z.string().nullable(),
  activityId: z.string().nullable(),
  targetName: z.string().nullable().optional().describe("The name of the fee's group or activity"),
  plannedSessions: z
    .number()
    .int()
    .nullable()
    .optional()
    .describe("`course` fees: the group's planned sessions in the term"),
  dueDay: z.number().int().nullable(),
  validFrom: z.string().nullable(),
  validTo: z.string().nullable(),
  sessionCount: z.number().int().nullable().optional().describe('`course` fees: the number of sessions'),
  dueOn: z.string().nullable().optional().describe('`course` fees: the due date of the single payment'),
  lateJoinRule: z.string().nullable().optional().describe('`course` fees: `pro_rata_sessions` or `full`'),
  instalments: z
    .array(z.object({ dueOn: z.string(), amount: z.number().int() }))
    .nullable()
    .optional()
    .describe('`course` fees paid in instalments: `{ dueOn, amount }` (grosz) each; null for one payment'),
  createdAt: z.string().nullable(),
  updatedAt: z.string().nullable(),
})

// --- Discount rules ---

export function discountRuleListItem(row: Row) {
  const conditions = json(row.conditions)
  return {
    id: String(row.id),
    name: text(row.name),
    kind: text(row.kind),
    percent: int(row.percent),
    amount: int(row.amount),
    conditions: {
      feePeriods: Array.isArray(conditions.feePeriods) ? (conditions.feePeriods as string[]) : [],
      fullRate: text(conditions.fullRate),
      personIds: Array.isArray(conditions.personIds) ? (conditions.personIds as string[]) : [],
    },
    validFrom: calendarDate(row.valid_from),
    validTo: calendarDate(row.valid_to),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  }
}

export type DiscountRuleListItem = ReturnType<typeof discountRuleListItem> & {
  persons?: { id: string; firstName: string; lastName: string }[]
}

/** Adds the names of a custom rule's persons. */
export async function attachRulePersons(payload: { items?: unknown[] }, ctx: CrudCtx): Promise<void> {
  const items = (payload.items ?? []) as DiscountRuleListItem[]
  const scope = listScope(ctx)
  if (items.length === 0 || !scope) return
  const persons = await findPersons(
    ctx.container,
    scope,
    items.flatMap((item) => item.conditions.personIds),
  )
  for (const item of items) {
    item.persons = item.conditions.personIds.flatMap((id) => {
      const person = persons.get(id)
      return person ? [{ id, firstName: person.firstName, lastName: person.lastName }] : []
    })
  }
}

export const discountRuleListItemSchema = z.object({
  id: z.uuid(),
  name: z.string().nullable(),
  kind: z.string().nullable(),
  percent: z.number().int().nullable(),
  amount: z.number().int().nullable().describe('Grosz'),
  conditions: z.object({
    feePeriods: z.array(z.string()),
    fullRate: z.string().nullable(),
    personIds: z.array(z.string()),
  }),
  persons: z
    .array(z.object({ id: z.uuid(), firstName: z.string(), lastName: z.string() }))
    .optional()
    .describe("The names of a custom rule's persons"),
  validFrom: z.string().nullable(),
  validTo: z.string().nullable(),
  createdAt: z.string().nullable(),
  updatedAt: z.string().nullable(),
})

// --- Charges ---

export function chargeListItem(row: Row) {
  const amount = int(row.amount) ?? 0
  const discountAmount = int(row.discount_amount) ?? 0
  return {
    id: String(row.id),
    sourceType: text(row.source_type),
    sourceId: text(row.source_id),
    personId: text(row.person_id),
    payerPersonId: text(row.payer_person_id),
    payerMissing: bool(row.payer_missing),
    payerInstitutionId: text(row.payer_institution_id),
    payeeInstitutionId: text(row.payee_institution_id),
    payerLabel: text(row.payer_label),
    periodLabel: text(row.period_label),
    description: text(row.description),
    amount,
    discountAmount,
    amountDue: amount - discountAmount,
    discountRuleId: text(row.discount_rule_id),
    dueDate: calendarDate(row.due_date),
    payee: text(row.payee),
    status: text(row.status),
    generationId: text(row.generation_id),
    cancelReason: text(row.cancel_reason),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  }
}

type PersonName = { firstName: string; lastName: string }

type InstitutionName = { id: string; name: string }

export type ChargeListItem = ReturnType<typeof chargeListItem> & {
  person?: PersonName | null
  payer?: PersonName | null
  payerInstitution?: InstitutionName | null
  payeeInstitution?: InstitutionName | null
  discountRuleName?: string | null
  paid?: number
  remaining?: number
  overdue?: boolean
  course?: ChargeCourse | null
}

/** A course charge's course (course fees spec REQ-CF04, #1489); null for every other charge. */
export const chargeCourseSchema = z
  .object({
    feeName: z.string(),
    sessionCount: z.number().int(),
    startsOn: z.string(),
    endsOn: z.string(),
    instalment: z.number().int().nullable().describe('The instalment of the charge (phase 3); null for one payment'),
    instalmentCount: z.number().int().nullable(),
    settlement: z
      .boolean()
      .optional()
      .describe('The settlement charge of a child who left the course (`course-settlement`; #1492)'),
  })
  .nullable()
  .optional()

const institutionNameSchema = z.object({ id: z.uuid(), name: z.string() })

export const chargeListItemSchema = z.object({
  id: z.uuid(),
  sourceType: z.string().nullable(),
  sourceId: z.string().nullable().describe('The fee of a `fee` charge'),
  personId: z.string().nullable(),
  person: z.object({ firstName: z.string(), lastName: z.string() }).nullable().optional(),
  payerPersonId: z.string().nullable(),
  payer: z.object({ firstName: z.string(), lastName: z.string() }).nullable().optional(),
  payerMissing: z.boolean(),
  payerInstitutionId: z.string().nullable().describe('The renter institution paying a `rental` charge'),
  payerInstitution: institutionNameSchema.nullable().optional(),
  payeeInstitutionId: z
    .string()
    .nullable()
    .describe('The institution receiving a `rental` charge; null reads "the facility owner"'),
  payeeInstitution: institutionNameSchema.nullable().optional(),
  payerLabel: z.string().nullable().describe('The typed-in name of an unregistered renter paying a `rental` charge'),
  periodLabel: z.string().nullable().describe('`YYYY-MM`, `one_off`, or `course` for a course charge'),
  course: chargeCourseSchema,
  description: z.string().nullable(),
  amount: z.number().int().describe('Grosz, before the discount'),
  discountAmount: z.number().int(),
  amountDue: z.number().int(),
  discountRuleId: z.string().nullable(),
  discountRuleName: z.string().nullable().optional(),
  dueDate: z.string().nullable(),
  payee: z.string().nullable().describe('`club` or `owner_institution` (a municipality)'),
  status: z.string().nullable(),
  generationId: z.string().nullable(),
  cancelReason: z.string().nullable(),
  paid: z.number().int().optional().describe('Grosz paid so far (reversing entries included)'),
  remaining: z.number().int().optional().describe('Grosz still to pay'),
  overdue: z.boolean().optional().describe('`open` or `partially_paid` past the due date — a derived marker'),
  createdAt: z.string().nullable(),
  updatedAt: z.string().nullable(),
})

// --- Online checkout (#110) ---

export const checkoutSummarySchema = z.object({
  id: z.uuid(),
  status: z.string().describe('`created`, `completed`, `failed`, `expired`'),
  state: z.string().describe('M-09: `received`, `in_progress`, `interrupted`'),
  chargeIds: z.array(z.uuid()),
  amount: z.number().int(),
  feeAmount: z.number().int(),
  total: z.number().int(),
  amountMismatch: z.boolean(),
  createdAt: z.string(),
})

export const errorSchema = z.object({ error: z.string(), code: z.string().optional() }).loose()

export const updateResponseSchema = z.object({
  ok: z.literal(true),
  id: z.uuid(),
  updatedAt: z.string(),
  actingRole: z.string(),
})

// --- Order campaigns (#115) ---

export const ORDER_CAMPAIGN_ENTITY_ID = 'payments:order_campaign'

/** A `uuid[]` column as the query engine hands it back: an array, or the Postgres literal `{a,b}`. */
function uuidList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String)
  if (typeof value === 'string') {
    const inner = value.replace(/^\{|\}$/g, '').trim()
    return inner ? inner.split(',').map((entry) => entry.replace(/"/g, '').trim()) : []
  }
  return []
}

export function orderCampaignListItem(row: Row) {
  return {
    id: String(row.id),
    name: text(row.name),
    sectionId: text(row.section_id),
    groupIds: uuidList(row.group_ids),
    closesOn: calendarDate(row.closes_on),
    paymentDueOn: calendarDate(row.payment_due_on),
    status: text(row.status),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  }
}

export type OrderCampaignListItem = ReturnType<typeof orderCampaignListItem> & {
  sectionName?: string | null
  groupNames?: string[]
  kpis?: CampaignKpis
}

/** Adds the section and group names and the KPIs of each listed campaign. */
export async function attachCampaignFacts(payload: { items?: unknown[] }, ctx: CrudCtx): Promise<void> {
  const items = (payload.items ?? []) as OrderCampaignListItem[]
  const scope = listScope(ctx)
  if (items.length === 0 || !scope) return
  const campaigns = items.map((item) => ({ id: item.id, sectionId: item.sectionId ?? '', groupIds: item.groupIds }))
  const [names, kpis] = await Promise.all([
    campaignNames(ctx.container, scope, campaigns),
    campaignsKpis(ctx.container, scope, campaigns),
  ])
  for (const item of items) {
    item.sectionName = item.sectionId ? (names.sections.get(item.sectionId) ?? null) : null
    item.groupNames = item.groupIds.flatMap((id) => {
      const name = names.groups.get(id)
      return name ? [name] : []
    })
    item.kpis = kpis.get(item.id)
  }
}

export const campaignKpisSchema = z.object({
  orders: z.number().int(),
  children: z.number().int().describe('Children of the campaign groups today'),
  missing: z.number().int().describe('Children without an order'),
  value: z.number().int().describe('Grosz due on the orders'),
  paid: z.number().int().describe('Grosz paid on the orders'),
  handedOver: z.number().int(),
  notHandedOver: z.number().int().describe('Orders whose kit is not handed over yet'),
})

export const orderCampaignListItemSchema = z.object({
  id: z.uuid(),
  name: z.string().nullable(),
  sectionId: z.string().nullable(),
  sectionName: z.string().nullable().optional(),
  groupIds: z.array(z.string()),
  groupNames: z.array(z.string()).optional(),
  closesOn: z.string().nullable(),
  paymentDueOn: z.string().nullable(),
  status: z.string().nullable().describe('`draft`, `open`, `closed`, `ordered`, `delivered`, `completed`'),
  kpis: campaignKpisSchema.optional(),
  createdAt: z.string().nullable(),
  updatedAt: z.string().nullable(),
})
