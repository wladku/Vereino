// `facilities.rental_series.create` and `facilities.rental_series.cancel_from` (season rentals spec phase 1,
// REQ-SR01–REQ-SR05, DD-SR01–DD-SR03, DD-SR08, DD-SR10; #1243):
// - create: under the organization's occupancy lock (DD-43) the pattern's dates are judged again with one window read
//   (DD-SR09); any date with an issue staff did not skip refuses the whole save (409 `rental_series_conflict` with the
//   dates and their codes, DD-SR02), otherwise the series and one ordinary `requested` rental per free date are
//   written in one transaction, each quoted with the rate of its own date, with its own deadlines and — with
//   `payments` — its own charge (DD-19, DD-SR04). The skipped dates become exception dates of the series;
// - cancel_from: every date holding its slot on or after a club date is cancelled by the R05 rule against its stored
//   deadline (`cancelled_free` / `cancelled_late`, the charge cancelled or forfeited); the series records
//   `cancelled_at` once nothing is left ahead. Serialized on the occupancy lock, so a second call finds nothing and
//   answers 409 `rental_series_nothing_to_cancel`.
// After the commit each rental's own event carries `seriesId` and `seriesBulk`, so the per-date renter e-mails stay
// silent, and one series event sends the one series e-mail (DD-SR08). Neither command is undoable: rental statuses
// only move forward (DD-46).
import { randomUUID } from 'node:crypto'
import { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { Recurrence, zonedInstant } from '@vereino/core'
import { assertTransition, authorizeScoped, foundationErrors } from '@/modules/foundation'
import { facilitiesErrors } from '../api/errors'
import { Rental, RentalSeries } from '../data/entities'
import { rentalSeriesCancelFromSchema, rentalSeriesCreateSchema } from '../data/validators'
import { NO_BILLING_DETAILS, hasBillingInput, resolveBillingDetails } from '../lib/billing'
import { billingDetailsAllowed } from '../lib/place-scope'
import { datesFrom, datesToCreate, refusedDates, withExdates } from '../lib/rental-series'
import { cancellationDeadline, cancellationOutcome, OCCUPYING_RENTAL_STATUSES, rentalTransitions } from '../lib/rentals'
import { chargeService, rentalChargeInputs } from '../services/charges'
import { clubTimeZone } from '../services/directory'
import { evaluateSeries } from '../services/rental-series'
import {
  PLACE_KINDS,
  assertPlaces,
  emitAfterCommit,
  existingPlaceSpec,
  facilitiesLog,
  inWriteTransaction,
  lockForOccupancy,
  placeTarget,
  renterName,
  rowLoader,
  throwFieldError,
  type FacilitiesCommandResult,
} from './shared'

export const RENTAL_SERIES_RESOURCE_KIND = 'facilities.rental_series'

/** The audit snapshot: ids, the pattern and the dates — never the encrypted renter or contact fields. */
export type RentalSeriesSnapshot = {
  id: string
  tenantId: string
  organizationId: string
  placeId: string
  renterType: RentalSeries['renterType']
  renterId: string | null
  renterCategory: RentalSeries['renterCategory']
  recurrenceRule: string
  exdates: string | null
  startsOn: string
  endsOn: string
  startTime: string
  units: number
  cancelledAt: string | null
  rentalIds: string[]
}

export type RentalSeriesCommandResult = FacilitiesCommandResult<RentalSeries, RentalSeriesSnapshot> & {
  rentals: Rental[]
}

export type RentalSeriesCancelResult = RentalSeriesCommandResult & {
  cancelled: Array<{ rentalId: string; status: 'cancelled_free' | 'cancelled_late' }>
  warnings: Array<{ rentalId: string; code: 'charge_paid' }>
}

export function rentalSeriesSnapshot(row: RentalSeries, rentalIds: readonly string[]): RentalSeriesSnapshot {
  return {
    id: row.id,
    tenantId: row.tenantId,
    organizationId: row.organizationId,
    placeId: row.placeId,
    renterType: row.renterType,
    renterId: row.renterId ?? null,
    renterCategory: row.renterCategory,
    recurrenceRule: row.recurrenceRule,
    exdates: row.exdates ?? null,
    startsOn: row.startsOn,
    endsOn: row.endsOn,
    startTime: row.startTime,
    units: row.units,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    rentalIds: [...rentalIds],
  }
}

const createSeriesCommand: CommandHandler<Record<string, unknown>, RentalSeriesCommandResult> = {
  id: 'facilities.rental_series.create',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const id = randomUUID()
    const now = new Date()
    const afterCommit: Array<() => Promise<void>> = []
    const result = await inWriteTransaction(ctx, 'facilities.rental_series.create', async (em) => {
      await lockForOccupancy(ctx, em)
      const authorized = await authorizeScoped(
        {
          input: rentalSeriesCreateSchema,
          resourceKind: RENTAL_SERIES_RESOURCE_KIND,
          // The club administrator and the facility attendant on their places, as for one-off rentals (season
          // rentals spec *Users, Permissions, and Scope*; owner decision on #1313).
          allowedKinds: PLACE_KINDS,
          resolveTarget: (parsed, _entity, scope) => placeTarget({ id, ...scope, placeId: parsed.placeId }),
        },
        rawInput,
        ctx,
        em,
      )
      const { parsed, tenantId, organizationId } = authorized
      const scope = { tenantId, organizationId }
      await assertPlaces(ctx, em, scope, [parsed.placeId])
      const name = await renterName(ctx, em, scope, parsed)
      // The renter's billing details (REQ-SR06): only the club administrator writes them (403 `scope_denied` for the
      // facility attendant, as on a one-off rental); the values are checked (422 `billing_details_invalid` at the
      // field). Every date copies the snapshot.
      if (hasBillingInput(parsed) && !billingDetailsAllowed(authorized.scope, true)) {
        await foundationErrors.throw('scope_denied')
      }
      const resolvedBilling = resolveBillingDetails(NO_BILLING_DETAILS, parsed)
      if (!resolvedBilling.ok) await throwFieldError('billing_details_invalid', resolvedBilling.field)
      const billing = resolvedBilling.ok ? resolvedBilling.details : NO_BILLING_DETAILS
      const renterId = parsed.renterType === 'unregistered' ? null : (parsed.renterId ?? null)
      const evaluation = await evaluateSeries(ctx.container, em, scope, { ...parsed, renterId }, now)
      const skip = new Set(parsed.skipDates)
      const refused = refusedDates(evaluation.dates, skip)
      if (refused.length > 0) {
        await facilitiesErrors.throw('rental_series_conflict', {
          dates: refused.map((date) => ({ date: date.date, issues: date.issues.map((issue) => issue.code) })),
        })
      }
      const created = datesToCreate(evaluation.dates, skip)
      if (created.length === 0) await throwFieldError('rental_series_empty', 'skipDates')
      const createdDays = new Set(created.map((date) => date.date))
      const skipped = evaluation.dates.filter((date) => !createdDays.has(date.date)).map((date) => date.date)
      const rule = Recurrence.serialize(withExdates(evaluation.rule, skipped))
      const series = em.create(RentalSeries, {
        id,
        ...scope,
        placeId: parsed.placeId,
        renterType: parsed.renterType,
        renterId,
        renterDisplayName: name,
        renterCategory: parsed.renterCategory,
        contactName: parsed.contactName ?? null,
        contactPhone: parsed.contactPhone ?? null,
        contactEmail: parsed.contactEmail ?? null,
        recurrenceRule: rule.rrule,
        exdates: rule.exdates,
        startsOn: parsed.startsOn,
        endsOn: parsed.endsOn,
        startTime: parsed.startTime,
        units: parsed.units,
        notes: parsed.notes ?? null,
        ...billing,
      })
      em.persist(series)
      const rentals = created.map((date) =>
        em.create(Rental, {
          id: randomUUID(),
          ...scope,
          placeId: parsed.placeId,
          renterType: parsed.renterType,
          renterId,
          renterDisplayName: name,
          renterCategory: parsed.renterCategory,
          contactName: parsed.contactName ?? null,
          contactPhone: parsed.contactPhone ?? null,
          contactEmail: parsed.contactEmail ?? null,
          purpose: parsed.purpose ?? null,
          requestedVia: parsed.requestedVia,
          startsAt: date.startsAt,
          endsAt: date.endsAt,
          units: parsed.units,
          rateId: date.rateId,
          amount: date.amount ?? 0,
          status: 'requested',
          cancellationDeadline: date.cancellationDeadline,
          paymentDeadline: date.paymentDeadline,
          regulationsAcceptedAt: parsed.regulationsAccepted ? now : null,
          regulationsAcceptedVia: parsed.regulationsAccepted ? parsed.requestedVia : null,
          seriesId: id,
          ...billing,
        }),
      )
      for (const row of rentals) em.persist(row)
      // DD-19 per date: with `payments` each date's charge is written in this transaction.
      const charges = chargeService(ctx.container)
      if (charges) {
        await em.flush()
        const inputs = await rentalChargeInputs(ctx.container, em, scope, rentals)
        for (const [index, row] of rentals.entries()) {
          const charge = await charges.createForSource(em, inputs[index], ctx)
          row.chargeId = charge.chargeId
          afterCommit.push(charge.afterCommit)
        }
      }
      return { entity: series, rentals, actingRole: authorized.actingRole, before: null }
    })
    for (const effect of afterCommit) await effect()
    const scope = { tenantId: result.entity.tenantId, organizationId: result.entity.organizationId }
    for (const row of result.rentals) {
      await emitAfterCommit('facilities.rental.requested', scope, {
        id: row.id,
        placeId: row.placeId,
        seriesId: result.entity.id,
        seriesBulk: true,
      })
    }
    await emitAfterCommit('facilities.rental_series.created', scope, {
      id: result.entity.id,
      placeId: result.entity.placeId,
    })
    return result
  },
  buildLog: async ({ result }) => ({
    ...(await facilitiesLog({
      result,
      resourceKind: RENTAL_SERIES_RESOURCE_KIND,
      labelKey: 'facilities.audit.rentalSeries.create',
      fallback: 'Enter a season rental',
      after: rentalSeriesSnapshot(
        result.entity,
        result.rentals.map((row) => row.id),
      ),
    })),
    // No redo input: the raw input holds the renter's name, contact and notes (#1664).
    replayable: false,
  }),
}

/** Cancels (free) or forfeits (late) the rental's charge in `em`'s transaction; nothing without `payments` or a charge. */
async function cancelCharge(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  row: Rental,
  to: 'cancelled_free' | 'cancelled_late',
): Promise<{ warning?: 'charge_paid'; afterCommit?: () => Promise<void> }> {
  const charges = chargeService(ctx.container)
  if (!charges || !row.chargeId) return {}
  return charges.cancelForSource(
    em,
    { sourceType: 'rental', sourceId: row.id, outcome: to === 'cancelled_free' ? 'cancelled' : 'forfeited' },
    ctx,
  )
}

const cancelFromCommand: CommandHandler<Record<string, unknown>, RentalSeriesCancelResult> = {
  id: 'facilities.rental_series.cancel_from',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const now = new Date()
    const afterCommit: Array<() => Promise<void>> = []
    const result = await inWriteTransaction(ctx, 'facilities.rental_series.cancel_from', async (em) => {
      await lockForOccupancy(ctx, em)
      const authorized = await authorizeScoped(
        {
          ...existingPlaceSpec(
            rentalSeriesCancelFromSchema,
            RENTAL_SERIES_RESOURCE_KIND,
            rowLoader(ctx, RentalSeries),
            PLACE_KINDS,
          ),
          // Serialized on the occupancy lock: a second call finds nothing left (409), not a stale version.
          lock: 'none',
        },
        rawInput,
        ctx,
        em,
      )
      const series = authorized.entity as RentalSeries
      const scope = { tenantId: series.tenantId, organizationId: series.organizationId }
      const timeZone = await clubTimeZone(ctx.container, scope, em)
      const fromDate = authorized.parsed.fromDate
      // Row-locked: a renter cancelling one date by its link at the same moment takes the same row lock.
      const rentals = await em.find(
        Rental,
        {
          ...scope,
          deletedAt: null,
          seriesId: series.id,
          status: { $in: [...OCCUPYING_RENTAL_STATUSES] },
          // Never a date that has already started: the lifecycle job closes it (DD-46).
          startsAt: { $gte: zonedInstant(fromDate, '00:00', timeZone), $gt: now },
        },
        { orderBy: { startsAt: 'asc', id: 'asc' }, lockMode: LockMode.PESSIMISTIC_WRITE },
      )
      const chosen = datesFrom(rentals, fromDate, timeZone)
      if (chosen.length === 0) await facilitiesErrors.throw('rental_series_nothing_to_cancel')
      const cancelled: RentalSeriesCancelResult['cancelled'] = []
      const warnings: RentalSeriesCancelResult['warnings'] = []
      const reason = authorized.parsed.reason?.trim() || null
      for (const row of chosen) {
        const to = cancellationOutcome(now, row.cancellationDeadline ?? cancellationDeadline(row.startsAt))
        await assertTransition(rentalTransitions, row.status, to)
        row.status = to
        row.updatedAt = now
        if (reason) row.decisionReason = reason
        const outcome = await cancelCharge(ctx, em, row, to)
        if (outcome.warning) warnings.push({ rentalId: row.id, code: outcome.warning })
        if (outcome.afterCommit) afterCommit.push(outcome.afterCommit)
        cancelled.push({ rentalId: row.id, status: to })
      }
      const left = await em.count(Rental, {
        ...scope,
        deletedAt: null,
        seriesId: series.id,
        status: { $in: [...OCCUPYING_RENTAL_STATUSES] },
        startsAt: { $gt: now },
        id: { $nin: chosen.map((row) => row.id) },
      })
      const before = rentalSeriesSnapshot(series, [])
      if (left === 0) series.cancelledAt = now
      series.updatedAt = now
      return { entity: series, rentals: chosen, cancelled, warnings, actingRole: authorized.actingRole, before }
    })
    for (const effect of afterCommit) await effect()
    const scope = { tenantId: result.entity.tenantId, organizationId: result.entity.organizationId }
    for (const row of result.rentals) {
      await emitAfterCommit('facilities.rental.cancelled', scope, {
        id: row.id,
        placeId: row.placeId,
        seriesId: result.entity.id,
        seriesBulk: true,
      })
    }
    await emitAfterCommit('facilities.rental_series.cancelled', scope, {
      id: result.entity.id,
      placeId: result.entity.placeId,
      cancelId: randomUUID(),
      rentalIds: result.rentals.map((row) => row.id),
    })
    return result
  },
  buildLog: async ({ result }) => ({
    ...(await facilitiesLog({
      result,
      resourceKind: RENTAL_SERIES_RESOURCE_KIND,
      labelKey: 'facilities.audit.rentalSeries.cancelFrom',
      fallback: 'Cancel a season rental from a date',
      after: rentalSeriesSnapshot(
        result.entity,
        result.rentals.map((row) => row.id),
      ),
    })),
    // No redo input: the raw input holds the free-text cancellation reason sent to the renter (#1664, #1295).
    replayable: false,
  }),
}

registerCommand(createSeriesCommand)
registerCommand(cancelFromCommand)
