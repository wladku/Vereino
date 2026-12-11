// Client-side helpers of the season series (season rentals spec phase 1, REQ-SR01–REQ-SR04; #1243): the API paths,
// the shapes the routes answer, the reads, the pattern text of a list row and the address of the create form.
// Authorization stays on the routes and commands.
import { apiCallOrThrow, readApiResultOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import type { StatusBadgeVariant } from '@open-mercato/ui/primitives/status-badge'
import { OWN_FORBIDDEN_HEADERS, nullWhenForbidden } from '@vereino/ui'
import type { BillingDetails } from '../lib/billing'
import type { RentalChargeState } from '../lib/rental-record'
import type { RentalStatus } from '../lib/rentals'
import type { Translate } from './facilities-client'
import type { QuoteIssue } from './rentals-client'
import { RENTALS_HREF } from './rentals-client'

export const SERIES_URL = '/api/facilities/rental-series'
export const SERIES_QUOTE_URL = '/api/facilities/rental-series/quote'

/** The query key prefix of every series read. */
export const SERIES_KEY = 'facilities-rental-series'

export const SERIES_CREATE_HREF = `${RENTALS_HREF}/series/create`

/** The B-24 Series tab. */
export const SERIES_TAB_HREF = `${RENTALS_HREF}?status=series`

export function seriesHref(id: string): string {
  return `${RENTALS_HREF}/series/${encodeURIComponent(id)}`
}

/** The create form prefilled from a rental (the "Make a season series" action, Q-SR04). */
export function seriesFromRentalHref(rentalId: string): string {
  return `${SERIES_CREATE_HREF}?fromRental=${encodeURIComponent(rentalId)}`
}

export type SeriesStatus = 'active' | 'ended' | 'cancelled'

export type SeriesRow = {
  id: string
  placeId: string
  renterType: 'institution' | 'person' | 'unregistered'
  renterId: string | null
  renterDisplayName: string
  renterCategory: string
  weekdays: number[]
  interval: number
  startTime: string
  units: number
  startsOn: string
  endsOn: string
  exdates: string[]
  status: SeriesStatus
  datesLeft: number
  cancelledAt: string | null
  createdAt: string
  updatedAt: string
}

export type SeriesDate = {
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

export type SeriesDetail = SeriesRow &
  BillingDetails & {
    contactName: string | null
    contactPhone: string | null
    contactEmail: string | null
    notes: string | null
    dates: SeriesDate[]
    currency: string
    totals: { total: number; open: number }
  }

export type SeriesList = { items: SeriesRow[]; total: number; page: number; pageSize: number; totalPages: number }

export type SeriesQuoteDate = {
  date: string
  startsAt: string
  endsAt: string
  amount: number | null
  cancellationDeadline: string
  paymentDeadline: string
  issues: QuoteIssue[]
  warnings: string[]
}

export type SeriesQuote = {
  timeZone: string
  currency: string
  dates: SeriesQuoteDate[]
  totals: { dates: number; free: number; amount: number }
}

export type SeriesCancelResult = {
  ok: true
  id: string
  cancelled: Array<{ rentalId: string; status: 'cancelled_free' | 'cancelled_late' }>
  warnings: Array<{ rentalId: string; code: 'charge_paid' }>
  cancelledAt: string | null
}

export function fetchSeriesList(query: Record<string, string>): Promise<SeriesList> {
  const params = new URLSearchParams(query)
  return readApiResultOrThrow<SeriesList>(`${SERIES_URL}?${params.toString()}`)
}

/**
 * One series, or null when the route refuses it (403: a series outside the facility attendant's places, #1313); the
 * refusal never reaches react-query, whose 403 raises the platform's "Access denied" toast.
 */
export function fetchSeries(id: string): Promise<SeriesDetail | null> {
  return nullWhenForbidden(() =>
    readApiResultOrThrow<SeriesDetail>(`${SERIES_URL}/${encodeURIComponent(id)}`, { headers: OWN_FORBIDDEN_HEADERS }),
  )
}

async function post<T>(url: string, body: unknown, errorMessage: string): Promise<T> {
  const call = await apiCallOrThrow<T>(
    url,
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
    { errorMessage },
  )
  return call.result as T
}

export function quoteSeries(body: Record<string, unknown>, errorMessage: string): Promise<SeriesQuote> {
  return post<SeriesQuote>(SERIES_QUOTE_URL, body, errorMessage)
}

export function createSeries(
  body: Record<string, unknown>,
  errorMessage: string,
): Promise<{ id: string; rentalIds: string[] }> {
  return post<{ id: string; rentalIds: string[] }>(SERIES_URL, body, errorMessage)
}

export function cancelSeriesFrom(
  id: string,
  body: { fromDate: string; reason?: string | null },
  errorMessage: string,
): Promise<SeriesCancelResult> {
  return post<SeriesCancelResult>(`${SERIES_URL}/${encodeURIComponent(id)}/cancel-from`, body, errorMessage)
}

const SERIES_STATUS_VARIANTS: Record<SeriesStatus, StatusBadgeVariant> = {
  active: 'success',
  ended: 'neutral',
  cancelled: 'warning',
}

export function seriesStatusVariant(status: SeriesStatus): StatusBadgeVariant {
  return SERIES_STATUS_VARIANTS[status]
}

/** "Tue, Thu · every 2 weeks · 19:00 · 2 × 90 min" — the pattern of a series row. */
export function seriesPatternText(t: Translate, row: Pick<SeriesRow, 'weekdays' | 'interval' | 'startTime' | 'units'>) {
  const days = row.weekdays.map((day) => t(`facilities.weekdays.short.${String(day)}`)).join(', ')
  const every =
    row.interval > 1
      ? t('facilities.rentalSeries.pattern.everyN', { weeks: row.interval })
      : t('facilities.rentalSeries.pattern.weekly')
  return t('facilities.rentalSeries.pattern.text', {
    days,
    every,
    time: row.startTime,
    units: t('facilities.rentals.units.label', { units: row.units, minutes: row.units * 90 }),
  })
}

/** The 409 `rental_series_conflict` dates (date and issue codes), or none for another error. */
export function seriesConflictDates(error: unknown): Array<{ date: string; issues: string[] }> {
  const dates = (error as { dates?: unknown } | null)?.dates
  if (!Array.isArray(dates)) return []
  return dates.flatMap((entry: unknown) => {
    const date = (entry as { date?: unknown } | null)?.date
    const issues = (entry as { issues?: unknown } | null)?.issues
    return typeof date === 'string' && Array.isArray(issues)
      ? [{ date, issues: issues.filter((code): code is string => typeof code === 'string') }]
      : []
  })
}
