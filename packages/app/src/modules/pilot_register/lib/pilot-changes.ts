// The operator's changes to a pilot row as pure functions (pilot register spec *API* → update, mark-paid, extend, end;
// REQ-PR02, REQ-PR03, REQ-PR05; #993). Each takes the row's current fields and returns the new ones or the error code
// the command throws. The commands load, lock, check the version, apply and log.
import type { CalendarDate } from '@vereino/core'
import { MAX_LENGTH_MONTHS, effectiveFirstPaidMonth, extendedDates, isFirstOfMonth, storedEndDate } from './pilot-dates'
import {
  actionAllowed,
  correctionNeedsStart,
  statusAfter,
  statusOnStart,
  type CorrectableStatus,
  type PilotStatus,
} from './status'

export type PilotFields = {
  counted: boolean
  status: PilotStatus
  startDate: CalendarDate | null
  lengthMonths: number
  endDate: CalendarDate | null
  firstPaidMonth: CalendarDate | null
  firstPaidMonthOverridden: boolean
  agreedTierLabel: string | null
  decidedAt: Date | null
  reminder30SentAt: Date | null
  reminder7SentAt: Date | null
  note: string | null
}

export type PilotChangeError =
  'pilot_invalid_transition' | 'invalid_first_paid_month' | 'length_too_long' | 'start_date_required'

export type PilotChange = { ok: true; fields: PilotFields } | { ok: false; error: PilotChangeError }

export type PilotUpdatePatch = {
  startDate?: CalendarDate
  lengthMonths?: number
  /** A first day of a month; null returns to the computed month. */
  firstPaidMonth?: CalendarDate | null
  agreedTierLabel?: string | null
  counted?: boolean
  status?: CorrectableStatus
  note?: string | null
}

const fail = (error: PilotChangeError): PilotChange => ({ ok: false, error })

/** A first paid month must be a first day of a month on or after the start. */
export function validFirstPaidMonth(value: CalendarDate, startDate: CalendarDate | null): boolean {
  return isFirstOfMonth(value) && (startDate === null || value >= startDate)
}

/**
 * Recomputes the end and the computed first paid month; a changed end clears the sent reminders (DD-PR07: each
 * reminder once per end date).
 */
function withDates(before: PilotFields, next: PilotFields, endDate: CalendarDate | null): PilotFields {
  const endChanged = endDate !== before.endDate
  return {
    ...next,
    endDate,
    firstPaidMonth: effectiveFirstPaidMonth(endDate, next.firstPaidMonth, next.firstPaidMonthOverridden),
    reminder30SentAt: endChanged ? null : next.reminder30SentAt,
    reminder7SentAt: endChanged ? null : next.reminder7SentAt,
  }
}

function decisionOf(status: PilotStatus, current: Date | null, now: Date): Date | null {
  if (status === 'paid' || status === 'ended') return current ?? now
  return null
}

/** `PUT /api/pilot_register/pilots/{id}`: start, length, first paid month, agreed tier, counted, status, note. */
export function applyUpdate(before: PilotFields, patch: PilotUpdatePatch, now: Date): PilotChange {
  const next: PilotFields = { ...before }
  if (patch.lengthMonths !== undefined) {
    if (patch.lengthMonths > MAX_LENGTH_MONTHS) return fail('length_too_long')
    next.lengthMonths = patch.lengthMonths
  }
  if (patch.startDate !== undefined) {
    next.startDate = patch.startDate
    next.status = statusOnStart(next.status)
  }
  if (patch.firstPaidMonth !== undefined) {
    if (patch.firstPaidMonth === null) {
      next.firstPaidMonthOverridden = false
      next.firstPaidMonth = null
    } else {
      if (!validFirstPaidMonth(patch.firstPaidMonth, next.startDate)) return fail('invalid_first_paid_month')
      next.firstPaidMonthOverridden = true
      next.firstPaidMonth = patch.firstPaidMonth
    }
  }
  if (patch.agreedTierLabel !== undefined) next.agreedTierLabel = patch.agreedTierLabel
  if (patch.counted !== undefined) next.counted = patch.counted
  if (patch.note !== undefined) next.note = patch.note
  if (patch.status !== undefined) {
    if (correctionNeedsStart(patch.status) && !next.startDate) return fail('start_date_required')
    next.status = patch.status
    next.decidedAt = decisionOf(patch.status, before.decidedAt, now)
  }
  const endDate =
    patch.startDate !== undefined || patch.lengthMonths !== undefined
      ? storedEndDate(next.startDate, next.lengthMonths)
      : before.endDate
  return { ok: true, fields: withDates(before, next, endDate) }
}

/** `POST …/mark-paid`: paid from `firstPaidMonth` by the agreed tier. */
export function applyMarkPaid(
  before: PilotFields,
  input: { firstPaidMonth: CalendarDate; agreedTierLabel: string },
  now: Date,
): PilotChange {
  if (!actionAllowed('mark_paid', before.status)) return fail('pilot_invalid_transition')
  if (!validFirstPaidMonth(input.firstPaidMonth, before.startDate)) return fail('invalid_first_paid_month')
  const computed = effectiveFirstPaidMonth(before.endDate, null, false)
  return {
    ok: true,
    fields: {
      ...before,
      status: statusAfter('mark_paid'),
      decidedAt: now,
      agreedTierLabel: input.agreedTierLabel,
      firstPaidMonth: input.firstPaidMonth,
      firstPaidMonthOverridden: input.firstPaidMonth !== computed,
    },
  }
}

/** `POST …/extend`: adds months (from today when the end has passed); back to `pilot`; the first paid month is recomputed. */
export function applyExtend(before: PilotFields, months: number, today: CalendarDate): PilotChange {
  if (!actionAllowed('extend', before.status)) return fail('pilot_invalid_transition')
  const dates = extendedDates(before, months, today)
  if (!dates) return fail('pilot_invalid_transition')
  if (dates.lengthMonths > MAX_LENGTH_MONTHS) return fail('length_too_long')
  const next: PilotFields = {
    ...before,
    status: statusAfter('extend'),
    decidedAt: null,
    lengthMonths: dates.lengthMonths,
    firstPaidMonth: null,
    firstPaidMonthOverridden: false,
  }
  return { ok: true, fields: withDates(before, next, dates.endDate) }
}

/** `POST …/end`: the club has left (offboarding is a separate shell step). */
export function applyEnd(before: PilotFields, now: Date): PilotChange {
  if (!actionAllowed('end', before.status)) return fail('pilot_invalid_transition')
  return { ok: true, fields: { ...before, status: statusAfter('end'), decidedAt: now } }
}

/** The fields of an update request that change the row (without the id, version and reason). */
export function patchOf(
  input: PilotUpdatePatch & { id?: string; updatedAt?: string; reason?: string },
): PilotUpdatePatch {
  return {
    startDate: input.startDate,
    lengthMonths: input.lengthMonths,
    firstPaidMonth: input.firstPaidMonth,
    agreedTierLabel: input.agreedTierLabel,
    counted: input.counted,
    status: input.status,
    note: input.note,
  }
}

/** True when `patch` changes nothing it names (an empty update is refused as a validation error). */
export function isEmptyPatch(patch: PilotUpdatePatch): boolean {
  return Object.values(patch as Record<string, unknown>).every((value) => value === undefined)
}
