// P-24 parse service (foundation II DD-G01, DD-G14): turns a stored or submitted rule into a `Recurrence` or the
// coded 422 — `recurrence_unsupported` naming the part outside the subset, `recurrence_invalid` with its reason
// (including an end before the first day), `daily_too_long` for a daily rule over 31 days (any-discipline DD-AD10).
// The maths is `@vereino/core`'s; this file only maps its typed result.
import {
  Recurrence,
  type CalendarDate,
  type Recurrence as RecurrenceRule,
  type RecurrenceError,
  type RecurrenceFrequency,
} from '@vereino/core'
import { foundationErrors } from '../api/errors'

export type ParseRecurrenceInput = {
  /** The RRULE value, optionally with an `EXDATE` line (the stored text). */
  rrule: string
  /** Exception dates given separately (`YYYY-MM-DD`). */
  exdates?: readonly CalendarDate[]
  /** The series' first day: an `UNTIL` before it is invalid. */
  startsOn: CalendarDate
  /** The frequencies the caller accepts (default weekly only); `activities` opts in to `DAILY` (DD-AD10). */
  frequencies?: readonly RecurrenceFrequency[]
}

function throwRecurrenceError(error: RecurrenceError): Promise<never> {
  if (error.code === 'recurrence_unsupported') return foundationErrors.throw(error.code, { part: error.part })
  if (error.code === 'recurrence_invalid') return foundationErrors.throw(error.code, { reason: error.reason })
  return foundationErrors.throw(error.code)
}

export async function parseRecurrence(input: ParseRecurrenceInput): Promise<RecurrenceRule> {
  const options = input.frequencies ? { frequencies: input.frequencies } : {}
  const result = Recurrence.parse(input.rrule, input.exdates ?? [], options)
  if (!result.ok) return throwRecurrenceError(result.error)
  const startProblem = Recurrence.checkStart(result.value, input.startsOn)
  if (startProblem) return throwRecurrenceError(startProblem)
  return result.value
}
