// Staging pilots and watched rows of the operator usage statistics (operator usage statistics spec *Rules* → Staging
// pilot, Watched row, Group, Not counted; DD-US11, REQ-US06; #1400). Pure. A staging pilot is a not counted row the
// operator marked on a non-production instance: it is watched (the full statistics in its own group "Staging pilot")
// while its `counted` flag, dates, status moves, reminders and lapse rule stay as they are. Unmarked not counted rows
// are collected but never watched.
import type { CalendarDate } from '@vereino/core'
import type { PilotStatus } from './status'

/** A group of the usage list and comparison: a counted row's register status, or every staging pilot together. */
export type UsageGroup = PilotStatus | 'staging_pilot'

export type StagingFacts = { counted: boolean; stagingPilot: boolean }

/** A row that gets the statistics' flag, e-mails, summary and comparison: counted, or a staging pilot. */
export function isWatched(row: StagingFacts): boolean {
  return row.counted || row.stagingPilot
}

/** The group of a row; null for a not counted row without the mark (the "Not counted" tab). */
export function usageGroupOf(row: StagingFacts & { status: PilotStatus }): UsageGroup | null {
  if (row.counted) return row.status
  return row.stagingPilot ? 'staging_pilot' : null
}

/**
 * Why marking a row is refused, or null: on a production instance (a staging copy of production never carries a mark)
 * and on a counted row (it already has the full statistics). Removing a mark is never refused.
 */
export function stagingPilotRefusal(
  row: { counted: boolean },
  mark: boolean,
  production: boolean,
): 'staging_pilot_not_allowed' | null {
  if (!mark) return null
  return production || row.counted ? 'staging_pilot_not_allowed' : null
}

/** The row's mark after the action: the marking day is kept when the row was already marked. */
export function stagingPilotFields(
  current: { stagingPilot: boolean; stagingPilotSince: CalendarDate | null },
  mark: boolean,
  today: CalendarDate,
): { stagingPilot: boolean; stagingPilotSince: CalendarDate | null } {
  if (!mark) return { stagingPilot: false, stagingPilotSince: null }
  return { stagingPilot: true, stagingPilotSince: current.stagingPilot ? (current.stagingPilotSince ?? today) : today }
}
