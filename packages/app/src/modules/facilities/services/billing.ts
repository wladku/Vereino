// The renter billing reads of `facilities` (season rentals spec REQ-SR06, REQ-SR07, DD-SR06, DD-SR07; #1244):
// - the monthly billing list: the club's rentals that start in the month (club zone) and are owed — confirmed, done,
//   cancelled late, no-show —, with the live state of their charges (`payments.chargeService.statusOf`, the rental
//   register when `payments` is off) and the period of their season series (#1302), grouped per renter by the pure
//   `billingList`;
// - the billing prefill of a registered renter: the details of that renter's latest rental with any.
// Encrypted columns are read with `findWithDecryption`; an `IS NULL` test on an encrypted column is safe (null stays
// null). Everything is read in the caller's trusted scope.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { Rental, RentalSeries } from '../data/entities'
import {
  BILLED_RENTAL_STATUSES,
  billingList,
  billingMonthWindow,
  type BillingDetails,
  type BillingList,
  type BillingSeries,
} from '../lib/billing'
import { rentalChargeState } from '../lib/rental-record'
import { chargeService } from './charges'
import { clubRequestSettings, findPlaces, type FacilitiesScope } from './directory'

/** The billing list of `month` (`YYYY-MM`). `ctx` is the caller's request context, which the charge service reads. */
export async function billingReport(
  ctx: CommandRuntimeContext,
  scope: FacilitiesScope,
  query: { month: string; needsInvoice: boolean },
): Promise<BillingList> {
  const container = ctx.container
  const em = container.resolve<EntityManager>('em').fork()
  const { timeZone, currency } = await clubRequestSettings(container, scope, em)
  const window = billingMonthWindow(query.month, timeZone)
  const rentals = await findWithDecryption(
    em,
    Rental,
    {
      ...scope,
      deletedAt: null,
      startsAt: { $gte: window.start, $lt: window.end },
      // The invoice filter is per renter (their latest details), so `billingList` applies it, not the query.
      status: { $in: [...BILLED_RENTAL_STATUSES] },
    },
    { orderBy: { startsAt: 'asc', id: 'asc' } },
    scope,
  )
  const places = await findPlaces(container, scope, [...new Set(rentals.map((row) => row.placeId))], em)
  const seriesIds = [...new Set(rentals.flatMap((row) => (row.seriesId ? [row.seriesId] : [])))]
  const seriesRows =
    seriesIds.length > 0
      ? await em.find(RentalSeries, { ...scope, id: { $in: seriesIds } }, { fields: ['id', 'startsOn', 'endsOn'] })
      : []
  const periods = new Map(seriesRows.map((row) => [row.id, row]))
  const seriesOf = (seriesId: string | null | undefined): BillingSeries | null => {
    if (!seriesId) return null
    const period = periods.get(seriesId)
    return { id: seriesId, startsOn: period?.startsOn ?? null, endsOn: period?.endsOn ?? null }
  }
  const charges = chargeService(container)
  const chargeIds = rentals.flatMap((row) => (row.chargeId ? [row.chargeId] : []))
  const statuses = charges && chargeIds.length > 0 ? await charges.statusOf(chargeIds, ctx) : new Map<string, string>()
  return billingList(
    rentals.map((row) => ({
      id: row.id,
      placeId: row.placeId,
      placeName: places.get(row.placeId)?.name ?? '',
      renterType: row.renterType,
      renterId: row.renterId ?? null,
      renterDisplayName: row.renterDisplayName,
      start: row.startsAt,
      end: row.endsAt,
      units: row.units,
      amount: row.amount,
      status: row.status,
      chargeState: rentalChargeState(row.chargeId, statuses),
      billingName: row.billingName ?? null,
      billingAddress: row.billingAddress ?? null,
      billingTaxId: row.billingTaxId ?? null,
      needsInvoice: row.needsInvoice,
      series: seriesOf(row.seriesId),
    })),
    { month: query.month, timeZone, currency, needsInvoice: query.needsInvoice },
  )
}

/**
 * The billing details of a registered renter's latest rental (by creation) that carries any, or null — also for a
 * renter of another club, which no row of this scope names.
 */
export async function renterBilling(
  container: AwilixContainer,
  scope: FacilitiesScope,
  renter: { renterType: 'institution' | 'person'; renterId: string },
): Promise<BillingDetails | null> {
  const em = container.resolve<EntityManager>('em').fork()
  const [row] = await findWithDecryption(
    em,
    Rental,
    {
      ...scope,
      deletedAt: null,
      renterType: renter.renterType,
      renterId: renter.renterId,
      $or: [
        { billingName: { $ne: null } },
        { billingAddress: { $ne: null } },
        { billingTaxId: { $ne: null } },
        { needsInvoice: true },
      ],
    },
    { orderBy: { createdAt: 'desc', id: 'desc' }, limit: 1 },
    scope,
  )
  if (!row) return null
  return {
    billingName: row.billingName ?? null,
    billingAddress: row.billingAddress ?? null,
    billingTaxId: row.billingTaxId ?? null,
    needsInvoice: row.needsInvoice,
  }
}
