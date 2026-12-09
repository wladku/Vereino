// Season rental series (season rentals spec phase 1, REQ-SR01–REQ-SR04, DD-SR02, DD-SR09, DD-SR10; #1243):
// - `evaluateSeries`: the pattern's dates in the club zone, each judged by the batched assessor against one window
//   read — shared by the quote (nothing written) and the create command (under the occupancy lock);
// - `listSeries` / `seriesDetail`: the staff reads of the series with their derived status (DD-SR10), the dates with
//   their status, amount and charge state, and the totals. Reads are narrowed to the caller's organization; the routes
//   admit the club administrator only.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { findOneWithDecryption, findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import type { AwilixContainer } from 'awilix'
import { Recurrence, type CalendarDate } from '@vereino/core'
import { throwFieldError } from '../commands/shared'
import { Rental, RentalSeries } from '../data/entities'
import type { RenterCategory } from '../lib/rates'
import { rentalChargeState, type RentalChargeState } from '../lib/rental-record'
import {
  ruleInterval,
  ruleWeekdays,
  seriesDates,
  seriesStart,
  seriesStatus,
  seriesTotals,
  type SeriesStatus,
} from '../lib/rental-series'
import { NO_BILLING_DETAILS, type BillingDetails } from '../lib/billing'
import type { RentalIssue, RentalWarningCode } from '../lib/rental-slot-judge'
import { OCCUPYING_RENTAL_STATUSES, type RenterType, type RentalStatus } from '../lib/rentals'
import { chargeService } from './charges'
import { clubRequestSettings, clubTimeZone, type FacilitiesScope } from './directory'
import { assessRentalSlots } from './rental-slot'

/** The field each pattern error is shown at in the series form. */
const PATTERN_FIELDS = {
  rental_series_pattern_invalid: 'weekdays',
  rental_series_too_long: 'endsOn',
  rental_series_empty: 'exdates',
} as const

export type SeriesInput = {
  placeId: string
  renterType?: RenterType | null
  renterId?: string | null
  renterCategory: RenterCategory
  weekdays: readonly number[]
  interval: number
  startTime: string
  units: number
  startsOn: CalendarDate
  endsOn: CalendarDate
  exdates: readonly CalendarDate[]
}

export type SeriesDateResult = {
  date: CalendarDate
  startsAt: Date
  endsAt: Date
  amount: number | null
  rateId: string | null
  appliedCategory: RenterCategory | null
  cancellationDeadline: Date
  paymentDeadline: Date
  issues: RentalIssue[]
  warnings: RentalWarningCode[]
}

export type SeriesEvaluation = { rule: Recurrence; timeZone: string; dates: SeriesDateResult[] }

/**
 * Every date of the pattern with its result (REQ-SR01): the 422 pattern errors at their field, then one window read
 * and the per-date judgement (a start in the past included). Reads with `em`: under the occupancy lock the result
 * stands until the commit.
 */
export async function evaluateSeries(
  container: AwilixContainer,
  em: EntityManager,
  scope: FacilitiesScope,
  input: SeriesInput,
  now: Date,
): Promise<SeriesEvaluation> {
  const expanded = seriesDates({
    weekdays: input.weekdays,
    interval: input.interval,
    startsOn: input.startsOn,
    endsOn: input.endsOn,
    exdates: input.exdates,
  })
  if (!expanded.ok) return throwFieldError(expanded.code, PATTERN_FIELDS[expanded.code])
  const timeZone = await clubTimeZone(container, scope, em)
  const slots = expanded.dates.map((date) => ({
    startsAt: seriesStart(date, input.startTime, timeZone),
    units: input.units,
    renterCategory: input.renterCategory,
    checkStart: true,
  }))
  const renterId = input.renterType === 'unregistered' ? null : (input.renterId ?? null)
  const judged = await assessRentalSlots(
    container,
    em,
    scope,
    { placeId: input.placeId, renterType: input.renterType ?? null, renterId },
    slots,
    now,
  )
  const dates = expanded.dates.map((date, index) => {
    const slot = slots[index]
    const result = judged[index]
    return {
      date,
      startsAt: slot.startsAt,
      endsAt: result.endsAt,
      amount: result.amount,
      rateId: result.rateId,
      appliedCategory: result.appliedCategory,
      cancellationDeadline: result.cancellationDeadline,
      paymentDeadline: result.paymentDeadline,
      issues: result.issues,
      warnings: result.warnings,
    }
  })
  return { rule: expanded.rule, timeZone, dates }
}

/** The quote route's read: the evaluation on a fresh EntityManager, outside any transaction and lock. */
export function quoteSeriesDates(
  container: AwilixContainer,
  scope: FacilitiesScope,
  input: SeriesInput,
  now: Date,
): Promise<SeriesEvaluation> {
  return evaluateSeries(container, container.resolve<EntityManager>('em').fork(), scope, input, now)
}

/** The quote's totals: how many dates, how many free, and the amount of the free ones. */
export function evaluationTotals(dates: readonly SeriesDateResult[]): { dates: number; free: number; amount: number } {
  const free = dates.filter((date) => date.issues.length === 0)
  return { dates: dates.length, free: free.length, amount: free.reduce((sum, date) => sum + (date.amount ?? 0), 0) }
}

// --- Reads ---

export type SeriesDateItem = {
  rentalId: string
  startsAt: string
  endsAt: string
  status: RentalStatus
  amount: number
  chargeId: string | null
  chargeState: RentalChargeState
  cancellationDeadline: string | null
  needsReschedule: boolean
}

export type SeriesItem = {
  id: string
  placeId: string
  renterType: RenterType
  renterId: string | null
  renterDisplayName: string
  renterCategory: RenterCategory
  weekdays: number[]
  interval: number
  startTime: string
  units: number
  startsOn: string
  endsOn: string
  exdates: CalendarDate[]
  status: SeriesStatus
  datesLeft: number
  cancelledAt: string | null
  createdAt: string
  updatedAt: string
}

export type SeriesDetail = SeriesItem &
  BillingDetails & {
    contactName: string | null
    contactPhone: string | null
    contactEmail: string | null
    notes: string | null
    dates: SeriesDateItem[]
    /** The club currency of the amounts (#1310). */
    currency: string
    totals: { total: number; open: number }
  }

/** The `EXDATE` line of a stored series as dates. */
function storedExdates(row: RentalSeries): CalendarDate[] {
  if (!row.exdates) return []
  const parsed = Recurrence.parse(`${row.recurrenceRule}\n${row.exdates}`)
  return parsed.ok ? [...parsed.value.exdates] : []
}

function dayOf(value: unknown): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10)
}

function seriesItem(row: RentalSeries, rentals: readonly Pick<Rental, 'status' | 'startsAt'>[], now: Date): SeriesItem {
  const ahead = rentals.filter(
    (rental) => OCCUPYING_RENTAL_STATUSES.includes(rental.status) && rental.startsAt.getTime() > now.getTime(),
  )
  return {
    id: row.id,
    placeId: row.placeId,
    renterType: row.renterType,
    renterId: row.renterId ?? null,
    renterDisplayName: row.renterDisplayName,
    renterCategory: row.renterCategory,
    weekdays: ruleWeekdays(row.recurrenceRule),
    interval: ruleInterval(row.recurrenceRule),
    startTime: row.startTime,
    units: row.units,
    startsOn: dayOf(row.startsOn),
    endsOn: dayOf(row.endsOn),
    exdates: storedExdates(row),
    status: seriesStatus(row.cancelledAt ?? null, rentals, now),
    datesLeft: ahead.length,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

/** The ids of the organization's series with a date still ahead that holds its slot (the derived `active`). */
async function activeSeriesIds(em: EntityManager, scope: FacilitiesScope, now: Date): Promise<string[]> {
  const rows = await em.find(
    Rental,
    {
      ...scope,
      deletedAt: null,
      seriesId: { $ne: null },
      status: { $in: [...OCCUPYING_RENTAL_STATUSES] },
      startsAt: { $gt: now },
    },
    { fields: ['seriesId'] },
  )
  return [...new Set(rows.map((row) => row.seriesId as string))]
}

export type SeriesListQuery = { page: number; pageSize: number; status?: SeriesStatus; placeId?: string }

/**
 * The organization's series, newest first, filtered by the derived status in SQL (`active` = a date ahead that holds
 * its slot) and by place. `placeIds` limits the list to the caller's places (the facility attendant, #1313); null
 * lists every place.
 */
export async function listSeries(
  container: AwilixContainer,
  scope: FacilitiesScope,
  query: SeriesListQuery,
  now: Date,
  placeIds: readonly string[] | null,
): Promise<{ items: SeriesItem[]; total: number; page: number; pageSize: number; totalPages: number }> {
  const em = container.resolve<EntityManager>('em').fork()
  const where: Record<string, unknown> = { ...scope, deletedAt: null }
  if (query.status) {
    const active = await activeSeriesIds(em, scope, now)
    if (query.status === 'active') where.id = { $in: active }
    else {
      where.id = { $nin: active }
      where.cancelledAt = query.status === 'cancelled' ? { $ne: null } : null
    }
  }
  if (placeIds !== null) {
    where.placeId = query.placeId
      ? placeIds.includes(query.placeId)
        ? query.placeId
        : { $in: [] }
      : { $in: [...placeIds] }
  } else if (query.placeId) where.placeId = query.placeId
  const total = await em.count(RentalSeries, where)
  const decrypted = await findWithDecryption(
    em,
    RentalSeries,
    where,
    { orderBy: { createdAt: 'desc', id: 'desc' }, limit: query.pageSize, offset: (query.page - 1) * query.pageSize },
    scope,
  )
  const rentals =
    decrypted.length > 0
      ? await em.find(
          Rental,
          { ...scope, deletedAt: null, seriesId: { $in: decrypted.map((row) => row.id) } },
          { fields: ['id', 'seriesId', 'status', 'startsAt'] },
        )
      : []
  const items = decrypted.map((row) =>
    seriesItem(
      row,
      rentals.filter((rental) => rental.seriesId === row.id),
      now,
    ),
  )
  return { items, total, page: query.page, pageSize: query.pageSize, totalPages: Math.ceil(total / query.pageSize) }
}

/**
 * One series with its dates and totals; null when it is not the organization's, `'out_of_scope'` when its place is
 * not among `access.placeIds` (null = every place). The billing details only with `access.withBilling` (REQ-SR06: the
 * club administrator's, never the facility attendant's; #1313).
 */
export async function seriesDetail(
  ctx: CommandRuntimeContext,
  scope: FacilitiesScope,
  id: string,
  now: Date,
  access: { placeIds: readonly string[] | null; withBilling: boolean },
): Promise<SeriesDetail | 'out_of_scope' | null> {
  const em = ctx.container.resolve<EntityManager>('em').fork()
  const row = await findOneWithDecryption(em, RentalSeries, { id, ...scope, deletedAt: null }, {}, scope)
  if (!row) return null
  if (access.placeIds !== null && !access.placeIds.includes(row.placeId)) return 'out_of_scope'
  const rentals = await em.find(
    Rental,
    { ...scope, deletedAt: null, seriesId: row.id },
    { orderBy: { startsAt: 'asc', id: 'asc' } },
  )
  const charges = chargeService(ctx.container)
  const chargeIds = rentals.flatMap((rental) => (rental.chargeId ? [rental.chargeId] : []))
  const statuses =
    charges && chargeIds.length > 0 ? await charges.statusOf(chargeIds, ctx, em) : new Map<string, string>()
  const dates: SeriesDateItem[] = rentals.map((rental) => ({
    rentalId: rental.id,
    startsAt: rental.startsAt.toISOString(),
    endsAt: rental.endsAt.toISOString(),
    status: rental.status,
    amount: rental.amount,
    chargeId: rental.chargeId ?? null,
    chargeState: rentalChargeState(rental.chargeId, statuses),
    cancellationDeadline: rental.cancellationDeadline?.toISOString() ?? null,
    needsReschedule: rental.needsReschedule,
  }))
  return {
    ...seriesItem(row, rentals, now),
    contactName: row.contactName ?? null,
    contactPhone: row.contactPhone ?? null,
    contactEmail: row.contactEmail ?? null,
    notes: row.notes ?? null,
    // The renter's billing details (REQ-SR06): the club administrator's only.
    ...(access.withBilling
      ? {
          billingName: row.billingName ?? null,
          billingAddress: row.billingAddress ?? null,
          billingTaxId: row.billingTaxId ?? null,
          needsInvoice: row.needsInvoice,
        }
      : NO_BILLING_DETAILS),
    dates,
    currency: (await clubRequestSettings(ctx.container, scope, em)).currency,
    totals: seriesTotals(dates),
  }
}
