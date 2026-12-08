// Season rental series fixtures (#1243, season rentals spec phase 1, TEST-SR01…TEST-SR07): the series routes, a
// pattern of Tuesdays on the rental pitch, the rate update that ends a rate mid-season, and the club calendar dates a
// test builds on. Database facts are read by ids and unencrypted columns only.
import { expect, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays, nextWeekday } from './activities'
import { OPTIMISTIC_LOCK_HEADER, calendarDate, call } from './club'
import { listRates, type CodedError } from './facilities'

export const SERIES_API = '/api/facilities/rental-series'

export type SeriesQuoteDate = {
  date: string
  startsAt: string
  endsAt: string
  amount: number | null
  cancellationDeadline: string
  paymentDeadline: string
  issues: Array<{ code: string; conflicts?: Array<{ kind: string; id: string }> }>
  warnings: string[]
}

export type SeriesQuote = CodedError & {
  timeZone?: string
  dates?: SeriesQuoteDate[]
  totals?: { dates: number; free: number; amount: number }
}

export type SeriesCreated = CodedError & {
  id?: string
  rentalIds?: string[]
  dates?: Array<{ date: string; issues: string[] }>
}

export type SeriesDetail = CodedError & {
  id?: string
  status?: 'active' | 'ended' | 'cancelled'
  cancelledAt?: string | null
  exdates?: string[]
  datesLeft?: number
  renterDisplayName?: string
  dates?: Array<{ rentalId: string; startsAt: string; status: string; amount: number; chargeState: string }>
  totals?: { total: number; open: number }
}

export type SeriesCancelled = CodedError & {
  cancelled?: Array<{ rentalId: string; status: string }>
  warnings?: Array<{ rentalId: string; code: string }>
  cancelledAt?: string | null
}

/** A Tuesday at least `minDays` days ahead: the first date of a season in a test. */
export function firstTuesday(minDays = 8): string {
  return nextWeekday(addDays(calendarDate(), minDays), 'TU')
}

/** The pattern of `count` Tuesdays from `startsOn` at `startTime` (ISO weekday 2), one unit, external commercial. */
export function tuesdays(placeId: string, startsOn: string, count: number, startTime = '19:30') {
  return {
    placeId,
    renterCategory: 'external_commercial',
    weekdays: [2],
    interval: 1,
    startTime,
    units: 1,
    startsOn,
    endsOn: addDays(startsOn, (count - 1) * 7),
  }
}

/** The body of a series by an unregistered renter with a contact. */
export function seriesBody(pattern: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  return {
    ...pattern,
    renterType: 'unregistered',
    renterDisplayName: 'FC Example Amateurs',
    contactName: 'Jan Kontakt',
    contactPhone: '600 000 001',
    requestedVia: 'phone',
    regulationsAccepted: true,
    ...extra,
  }
}

export function quoteSeries(request: APIRequestContext, token: string, data: Record<string, unknown>) {
  return call<SeriesQuote>(request, 'POST', `${SERIES_API}/quote`, token, { data })
}

export function postSeries(request: APIRequestContext, token: string, data: Record<string, unknown>) {
  return call<SeriesCreated>(request, 'POST', SERIES_API, token, { data })
}

export function readSeries(request: APIRequestContext, token: string, id: string) {
  return call<SeriesDetail>(request, 'GET', `${SERIES_API}/${id}`, token)
}

export function listSeries(request: APIRequestContext, token: string, query = '') {
  return call<CodedError & { items?: Array<{ id: string; status: string }>; total?: number }>(
    request,
    'GET',
    `${SERIES_API}${query}`,
    token,
  )
}

export function cancelSeriesFrom(request: APIRequestContext, token: string, id: string, data: Record<string, unknown>) {
  return call<SeriesCancelled>(request, 'POST', `${SERIES_API}/${id}/cancel-from`, token, { data })
}

/** Ends the place's rate of `category` on `validTo` (`PUT /api/facilities/rental-rates` with its lock token). */
export async function endRate(
  request: APIRequestContext,
  token: string,
  placeId: string,
  category: string,
  validTo: string,
): Promise<void> {
  const rate = (await listRates(request, token, `&placeId=${placeId}`)).find((item) => item.renterCategory === category)
  if (!rate) throw new Error(`[internal] no ${category} rate on the place`)
  const updated = await call<CodedError>(request, 'PUT', '/api/facilities/rental-rates', token, {
    data: { id: rate.id, validTo },
    headers: { [OPTIMISTIC_LOCK_HEADER]: rate.updatedAt },
  })
  expect(updated.status, JSON.stringify(updated.body)).toBe(200)
}

/** How many rentals and series the organization holds (the "nothing written" check of a quote or a refused save). */
export async function seriesCounts(organizationId: string): Promise<{ rentals: number; series: number }> {
  return withClient(async (client) => {
    const rentals = await client.query<{ count: string }>(
      'select count(*) from facilities_rentals where organization_id = $1',
      [organizationId],
    )
    const series = await client.query<{ count: string }>(
      'select count(*) from facilities_rental_series where organization_id = $1',
      [organizationId],
    )
    return { rentals: Number(rentals.rows[0]?.count ?? 0), series: Number(series.rows[0]?.count ?? 0) }
  })
}

/** The `series_id` of each given rental, straight from the table (an unencrypted column). */
export async function seriesIdsOf(rentalIds: readonly string[]): Promise<Map<string, string | null>> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ id: string; series_id: string | null }>(
      'select id, series_id from facilities_rentals where id = any($1::uuid[])',
      [rentalIds],
    )
    return new Map(rows.map((row) => [row.id, row.series_id]))
  })
}

/** The stored billing columns of a series, straight from the table (REQ-SR06: name, address and tax id encrypted). */
export async function seriesBillingColumns(seriesId: string): Promise<{
  billing_name: string | null
  billing_address: string | null
  billing_tax_id: string | null
  needs_invoice: boolean
}> {
  return withClient(async (client) => {
    const { rows } = await client.query<{
      billing_name: string | null
      billing_address: string | null
      billing_tax_id: string | null
      needs_invoice: boolean
    }>(
      'select billing_name, billing_address, billing_tax_id, needs_invoice from facilities_rental_series where id = $1',
      [seriesId],
    )
    return rows[0]
  })
}
