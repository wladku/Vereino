// Status of a pilot and the operator's transitions (pilot register spec *Domain Vocabulary* → Status, *API* table;
// REQ-PR05, REQ-PR11; #993). `no_decision` is a display status only (DD-PR09): nothing is restricted by it.
export const PILOT_STATUSES = ['awaiting_activation', 'pilot', 'deciding', 'paid', 'ended', 'no_decision'] as const

export type PilotStatus = (typeof PILOT_STATUSES)[number]

/** The statuses the operator may set through Edit (a correction, e.g. after a club restore). */
export const CORRECTABLE_STATUSES = ['pilot', 'deciding', 'paid', 'ended'] as const

export type CorrectableStatus = (typeof CORRECTABLE_STATUSES)[number]

export type PilotAction = 'mark_paid' | 'extend' | 'end'

const REFUSED_FROM: Record<PilotAction, readonly PilotStatus[]> = {
  // A club that has not started, or has left, cannot start paying.
  mark_paid: ['awaiting_activation', 'ended'],
  // Only a running or undecided pilot is extended.
  extend: ['awaiting_activation', 'paid', 'ended'],
  end: ['ended'],
}

export function isPilotStatus(value: unknown): value is PilotStatus {
  return typeof value === 'string' && (PILOT_STATUSES as readonly string[]).includes(value)
}

/** True when `action` may run on a row in `status` (otherwise 409 `pilot_invalid_transition`). */
export function actionAllowed(action: PilotAction, status: PilotStatus): boolean {
  return !REFUSED_FROM[action].includes(status)
}

/** The status after `action` (an extension always returns the club to `pilot`). */
export function statusAfter(action: PilotAction): PilotStatus {
  if (action === 'mark_paid') return 'paid'
  if (action === 'end') return 'ended'
  return 'pilot'
}

/** A status correction needs a start date for the running statuses (`pilot`, `deciding`). */
export function correctionNeedsStart(status: CorrectableStatus): boolean {
  return status === 'pilot' || status === 'deciding'
}

/** The status of a row whose start was just set: a club awaiting activation starts its pilot, others keep theirs. */
export function statusOnStart(status: PilotStatus): PilotStatus {
  return status === 'awaiting_activation' ? 'pilot' : status
}

/** Days before the end from which a running pilot is `deciding` (Q-PR07: automatically, with the first reminder). */
export const DECIDING_DAYS = 30

/**
 * The status the daily job moves a counted row to on `today` (spec *Domain Vocabulary* → Deciding, REQ-PR11; #995):
 * `pilot` → `deciding` from `end − 30 days`; `pilot` or `deciding` → the placeholder `no_decision` from the day after
 * the end. Every other status, and a row without an end, stays as it is. `daysLeft` is `end − today` in days.
 */
export function dailyStatus(status: PilotStatus, daysLeft: number | null): PilotStatus {
  if (daysLeft === null || (status !== 'pilot' && status !== 'deciding')) return status
  if (daysLeft < 0) return 'no_decision'
  if (daysLeft <= DECIDING_DAYS) return 'deciding'
  return status
}
