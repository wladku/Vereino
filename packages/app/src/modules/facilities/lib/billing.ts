// Pure rules of a renter's billing details and the monthly billing list (season rentals spec REQ-SR06, REQ-SR07,
// DD-SR06, DD-SR07; #1244). Vereino issues no invoices: a rental carries a snapshot of the renter's billing details
// (name, address, Polish tax id, "needs an invoice"), and the billing list hands whoever issues the documents for the
// place's owner the month's owed rentals per renter. Nothing here reads the database or the clock (S3.5).
import { normalizePolishTaxId, zonedInstant } from '@vereino/core'
import { PAID_RENTAL_STATUSES, csvField, groszToDecimal } from './owner-report'
import type { RentalChargeState } from './rental-record'
import { localSlotOf, type RentalStatus, type RenterType } from './rentals'

export const BILLING_NAME_MAX_LENGTH = 200
export const BILLING_ADDRESS_MAX_LENGTH = 500
/** A NIP typed with separators and a `PL` prefix still fits; the stored value is the ten digits. */
export const BILLING_TAX_ID_MAX_LENGTH = 20

export type BillingDetails = {
  billingName: string | null
  billingAddress: string | null
  billingTaxId: string | null
  needsInvoice: boolean
}

/** What a form sends: an omitted field keeps the stored value, an empty text clears it. */
export type BillingInput = {
  billingName?: string | null
  billingAddress?: string | null
  billingTaxId?: string | null
  needsInvoice?: boolean
}

export const BILLING_INPUT_FIELDS = ['billingName', 'billingAddress', 'billingTaxId', 'needsInvoice'] as const

export const NO_BILLING_DETAILS: BillingDetails = {
  billingName: null,
  billingAddress: null,
  billingTaxId: null,
  needsInvoice: false,
}

/** Whether the input names any billing field (an omitted one is no input). */
export function hasBillingInput(input: BillingInput): boolean {
  return BILLING_INPUT_FIELDS.some((field) => input[field] !== undefined)
}

/** Whether the details hold anything worth handing over (a text or "needs an invoice"). */
export function hasBillingDetails(details: BillingDetails): boolean {
  return Boolean(details.billingName || details.billingAddress || details.billingTaxId || details.needsInvoice)
}

function textOf(next: string | null | undefined, current: string | null): string | null {
  return next === undefined ? current : next?.trim() || null
}

export type BillingResolution = { ok: true; details: BillingDetails } | { ok: false; field: keyof BillingInput }

/**
 * The details after `input` is applied to `current` (422 `billing_details_invalid` at the returned field otherwise):
 * a tax id must be a valid NIP (stored as its ten digits), and "needs an invoice" needs a name and an address.
 */
export function resolveBillingDetails(current: BillingDetails, input: BillingInput): BillingResolution {
  const billingName = textOf(input.billingName, current.billingName)
  const billingAddress = textOf(input.billingAddress, current.billingAddress)
  const typedTaxId = textOf(input.billingTaxId, current.billingTaxId)
  const needsInvoice = input.needsInvoice ?? current.needsInvoice
  const billingTaxId = typedTaxId === null ? null : normalizePolishTaxId(typedTaxId)
  if (typedTaxId !== null && billingTaxId === null) return { ok: false, field: 'billingTaxId' }
  if (needsInvoice && !billingName) return { ok: false, field: 'billingName' }
  if (needsInvoice && !billingAddress) return { ok: false, field: 'billingAddress' }
  return { ok: true, details: { billingName, billingAddress, billingTaxId, needsInvoice } }
}

/** Whether two snapshots differ (a correction that changes nothing is no change). */
export function billingDetailsDiffer(left: BillingDetails, right: BillingDetails): boolean {
  return BILLING_INPUT_FIELDS.some((field) => left[field] !== right[field])
}

// --- The billing list ---

/** The rentals a renter owes for (REQ-SR07): confirmed, done, cancelled late and no-show. */
export const BILLED_RENTAL_STATUSES: readonly RentalStatus[] = ['confirmed', 'done', 'cancelled_late', 'no_show']

/** A billing month, `YYYY-MM`. */
export const BILLING_MONTH_PATTERN = /^\d{4}-(?:0[1-9]|1[0-2])$/

/** The instants a billing month covers in the club zone: a rental counts in the month of its start. */
export function billingMonthWindow(month: string, timeZone: string): { start: Date; end: Date } {
  const [year, monthOfYear] = month.split('-').map(Number)
  const next =
    monthOfYear === 12 ? `${String(year + 1)}-01` : `${String(year)}-${String(monthOfYear + 1).padStart(2, '0')}`
  return {
    start: zonedInstant(`${month}-01`, '00:00', timeZone),
    end: zonedInstant(`${next}-01`, '00:00', timeZone),
  }
}

export type BilledRental = BillingDetails & {
  id: string
  placeId: string
  placeName: string
  renterType: RenterType
  renterId: string | null
  renterDisplayName: string
  start: Date
  end: Date
  units: number
  amount: number
  status: RentalStatus
  chargeState: RentalChargeState
  /** The season series the rental is a date of (#1302); null for a one-off rental. */
  series: BillingSeries | null
}

/** The season series a billed rental is a date of: its id and first and last date (`YYYY-MM-DD`, club zone). */
export type BillingSeries = { id: string; startsOn: string | null; endsOn: string | null }

/**
 * Whether the renter's payment for a rental is in: its charge is `paid`; a rental without a charge counts from the
 * rental register (confirmed or done), as the owner report does.
 */
export function rentalPaid(rental: Pick<BilledRental, 'status' | 'chargeState'>): boolean {
  if (rental.chargeState === 'none') return PAID_RENTAL_STATUSES.includes(rental.status)
  return rental.chargeState === 'paid'
}

export type BillingListRental = {
  id: string
  placeId: string
  placeName: string
  start: string
  end: string
  units: number
  amount: number
  status: RentalStatus
  chargeState: RentalChargeState
  paid: boolean
  series: BillingSeries | null
}

export type BillingListItem = {
  /**
   * `institution:<id>` / `person:<id>` for a registered renter; for an unregistered renter `series:<id>` for a season
   * series and `rental:<id>` for a one-off rental.
   */
  key: string
  renter: { type: RenterType; id: string | null; name: string }
  billing: BillingDetails | null
  rentals: BillingListRental[]
  total: number
  paid: number
  open: number
}

export type BillingList = {
  month: string
  timeZone: string
  currency: string
  items: BillingListItem[]
  total: number
  totals: { amount: number; paid: number; open: number }
}

function renterKey(rental: BilledRental): string {
  if (rental.renterId) return `${rental.renterType}:${rental.renterId}`
  return rental.series ? `series:${rental.series.id}` : `rental:${rental.id}`
}

/**
 * The billing list (REQ-SR07): one item per registered renter (`renter_type` + `renter_id`) and one per unregistered
 * renter's season series or one-off rental; every rental names its series (#1302). An item's renter name and billing details are those of its latest rental (the latest one with
 * details, null when none has any). `needsInvoice` keeps only the items whose details ask for an invoice. Items are
 * sorted by renter name, rentals by start.
 */
export function billingList(
  rentals: readonly BilledRental[],
  options: { month: string; timeZone: string; currency: string; needsInvoice: boolean },
): BillingList {
  const groups = new Map<string, BilledRental[]>()
  for (const rental of [...rentals].sort((a, b) => a.start.getTime() - b.start.getTime() || a.id.localeCompare(b.id))) {
    const key = renterKey(rental)
    groups.set(key, [...(groups.get(key) ?? []), rental])
  }
  const items: BillingListItem[] = []
  for (const [key, group] of groups) {
    const latest = group[group.length - 1]
    const withDetails = group.filter(hasBillingDetails).at(-1)
    const billing = withDetails
      ? {
          billingName: withDetails.billingName,
          billingAddress: withDetails.billingAddress,
          billingTaxId: withDetails.billingTaxId,
          needsInvoice: withDetails.needsInvoice,
        }
      : null
    if (options.needsInvoice && !billing?.needsInvoice) continue
    const listed = group.map((rental) => ({
      id: rental.id,
      placeId: rental.placeId,
      placeName: rental.placeName,
      start: rental.start.toISOString(),
      end: rental.end.toISOString(),
      units: rental.units,
      amount: rental.amount,
      status: rental.status,
      chargeState: rental.chargeState,
      paid: rentalPaid(rental),
      series: rental.series,
    }))
    const total = listed.reduce((sum, rental) => sum + rental.amount, 0)
    const paid = listed.reduce((sum, rental) => sum + (rental.paid ? rental.amount : 0), 0)
    items.push({
      key,
      renter: { type: latest.renterType, id: latest.renterId, name: latest.renterDisplayName },
      billing,
      rentals: listed,
      total,
      paid,
      open: total - paid,
    })
  }
  items.sort((a, b) => a.renter.name.localeCompare(b.renter.name) || a.key.localeCompare(b.key))
  const totals = items.reduce(
    (sum, item) => ({ amount: sum.amount + item.total, paid: sum.paid + item.paid, open: sum.open + item.open }),
    { amount: 0, paid: 0, open: 0 },
  )
  return {
    month: options.month,
    timeZone: options.timeZone,
    currency: options.currency,
    items,
    total: items.length,
    totals,
  }
}

/**
 * An item's rentals per season series (#1302), in the order each series first appears; the one-off rentals form one
 * group with a null series. Rentals keep their order inside a group.
 */
export function rentalsBySeries(
  rentals: readonly BillingListRental[],
): { series: BillingSeries | null; rentals: BillingListRental[] }[] {
  const groups = new Map<string, { series: BillingSeries | null; rentals: BillingListRental[] }>()
  for (const rental of rentals) {
    const key = rental.series?.id ?? ''
    const group = groups.get(key) ?? { series: rental.series, rentals: [] }
    group.rentals.push(rental)
    groups.set(key, group)
  }
  return [...groups.values()]
}

/** A series as `YYYY-MM-DD/YYYY-MM-DD` (ISO 8601 interval of its first and last date), empty when unknown. */
export function seriesPeriod(series: BillingSeries | null): string {
  return series?.startsOn && series.endsOn ? `${series.startsOn}/${series.endsOn}` : ''
}

/**
 * The billing list as CSV: one line per rental, with its renter and billing details repeated so a spreadsheet can
 * filter and sum by renter, and its season series (id and period; empty for a one-off rental) at the end; dates and wall times in the club zone, amounts in the club currency with two decimals.
 * Every free text goes through `csvField` (formula prefixes neutralized). UTF-8 with CRLF line ends.
 */
export function billingListCsv(list: BillingList): string {
  const header =
    'renter,renter_type,billing_name,billing_address,billing_tax_id,needs_invoice,date,from,to,place,units,amount,currency,status,charge_state,paid,series_id,series_period'
  const lines = list.items.flatMap((item) =>
    item.rentals.map((rental) => {
      const slot = localSlotOf(new Date(rental.start), new Date(rental.end), list.timeZone)
      return [
        csvField(item.renter.name),
        item.renter.type,
        csvField(item.billing?.billingName ?? ''),
        csvField(item.billing?.billingAddress ?? ''),
        item.billing?.billingTaxId ?? '',
        item.billing?.needsInvoice ? 'yes' : 'no',
        slot.date,
        slot.from,
        slot.to,
        csvField(rental.placeName),
        String(rental.units),
        groszToDecimal(rental.amount),
        list.currency,
        rental.status,
        rental.chargeState,
        rental.paid ? 'yes' : 'no',
        rental.series?.id ?? '',
        seriesPeriod(rental.series),
      ].join(',')
    }),
  )
  return [header, ...lines].join('\r\n') + '\r\n'
}
