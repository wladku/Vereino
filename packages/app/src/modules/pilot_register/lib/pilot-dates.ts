// The dates of a pilot (pilot register spec *Domain Vocabulary*, REQ-PR01; #993). Pure functions on calendar dates
// (`YYYY-MM-DD`, S6.5): the caller converts an instant to the club's "today" (S3.5).
//
// - end = the day before the same day of the month `length` months after the start; when that day does not exist in
//   the target month, the target month's last day (2027-01-15 + 3 → 2027-04-14; 2027-01-29 + 1 → 2027-02-28);
// - first paid month = the first day of the month after the end's month;
// - price guaranteed until = the last day of the 12th month counted from the first paid month.
import { isCalendarDate, type CalendarDate } from '@vereino/core'

/** Pilot length bounds in whole months (`length_too_long` above the maximum). */
export const MIN_LENGTH_MONTHS = 1
export const MAX_LENGTH_MONTHS = 36
export const DEFAULT_LENGTH_MONTHS = 3
/** One extension adds 1–12 months. */
export const MAX_EXTENSION_MONTHS = 12
/** Months the price is guaranteed for, counted from the first paid month. */
export const PRICE_GUARANTEE_MONTHS = 12

const DAY_MS = 24 * 60 * 60 * 1000

type Ymd = { year: number; month: number; day: number }

function parse(date: CalendarDate): Ymd {
  if (!isCalendarDate(date)) throw new RangeError(`[internal] not a calendar date: ${String(date)}`)
  return { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)), day: Number(date.slice(8, 10)) }
}

function format(year: number, month: number, day: number): CalendarDate {
  const probe = new Date(Date.UTC(year, month - 1, day))
  return probe.toISOString().slice(0, 10)
}

/** Days in `month` (1–12) of `year`. */
function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/** `date` moved by `days` (negative goes back). */
export function addDays(date: CalendarDate, days: number): CalendarDate {
  const { year, month, day } = parse(date)
  return format(year, month, day + days)
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: CalendarDate, to: CalendarDate): number {
  const a = parse(from)
  const b = parse(to)
  return Math.round((Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / DAY_MS)
}

/** True for a calendar date that is the first day of its month. */
export function isFirstOfMonth(value: unknown): value is CalendarDate {
  return isCalendarDate(value) && value.endsWith('-01')
}

/** The end date of a pilot of `lengthMonths` months that starts on `start` (vocabulary *End date*). */
export function pilotEndDate(start: CalendarDate, lengthMonths: number): CalendarDate {
  const { year, month, day } = parse(start)
  const index = year * 12 + (month - 1) + lengthMonths
  const targetYear = Math.floor(index / 12)
  const targetMonth = (index % 12) + 1
  const last = daysInMonth(targetYear, targetMonth)
  if (day > last) return format(targetYear, targetMonth, last)
  return format(targetYear, targetMonth, day - 1)
}

/** The first day of the month after the month of `end` (the computed first paid month). */
export function firstPaidMonthAfter(end: CalendarDate): CalendarDate {
  const { year, month } = parse(end)
  return format(year, month + 1, 1)
}

/** The last day of the 12th month counted from `firstPaidMonth` (2027-05-01 → 2028-04-30). */
export function priceGuaranteedUntil(firstPaidMonth: CalendarDate): CalendarDate {
  const { year, month } = parse(firstPaidMonth)
  return format(year, month + PRICE_GUARANTEE_MONTHS, 0)
}

/**
 * The whole number of months from `start` whose pilot end reaches `end` at least (the smallest length with
 * `pilotEndDate(start, length) >= end`); used to restate the length after an extension counted from today.
 */
export function lengthReaching(start: CalendarDate, end: CalendarDate): number {
  let length = MIN_LENGTH_MONTHS
  while (pilotEndDate(start, length) < end) length += 1
  return length
}

export type PilotDates = {
  startDate: CalendarDate | null
  lengthMonths: number
  endDate: CalendarDate | null
}

/** The end date a row stores for its start and length (null without a start). */
export function storedEndDate(startDate: CalendarDate | null, lengthMonths: number): CalendarDate | null {
  return startDate ? pilotEndDate(startDate, lengthMonths) : null
}

/**
 * An extension by `months` (vocabulary *Extension*): while the end is today or later the months are added to the
 * length; when the end has already passed, the new end is `today + months − 1 day` and the length is restated as the
 * months that reach it. Null without a start date (nothing to extend).
 */
export function extendedDates(
  current: PilotDates,
  months: number,
  today: CalendarDate,
): { lengthMonths: number; endDate: CalendarDate } | null {
  if (!current.startDate) return null
  const end = current.endDate ?? pilotEndDate(current.startDate, current.lengthMonths)
  if (end >= today) {
    const lengthMonths = current.lengthMonths + months
    return { lengthMonths, endDate: pilotEndDate(current.startDate, lengthMonths) }
  }
  const endDate = pilotEndDate(today, months)
  return { lengthMonths: lengthReaching(current.startDate, endDate), endDate }
}

/** The first paid month a row shows: the operator's choice, else the month after the end, else null. */
export function effectiveFirstPaidMonth(
  endDate: CalendarDate | null,
  stored: CalendarDate | null,
  overridden: boolean,
): CalendarDate | null {
  if (overridden && stored) return stored
  return endDate ? firstPaidMonthAfter(endDate) : null
}

/** Days from `today` to the end (0 on the last day, negative after it), or null without an end. */
export function daysLeft(endDate: CalendarDate | null, today: CalendarDate): number | null {
  return endDate ? daysBetween(today, endDate) : null
}
