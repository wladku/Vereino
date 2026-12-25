// The `activities` milestone of a club's first steps (#1950): `first_session_with_attendance`, the start of the club's
// earliest session that has attendance rows (exact). A deleted session or row counts; a cancelled session and one that
// has not started yet (`startAt` after `now`) do not: a declaration ahead of a session is no session held. Pure: the
// contributor reads the candidates, this folds them.
import {
  clubMilestonesOf,
  earliestInScope,
  type ClubMilestoneKey,
  type ClubMilestones,
  type ScopedEvidence,
} from '@vereino/core'

export type SessionEvidence = ScopedEvidence & { startAt: Date | string; status: string; hasAttendance: boolean }

export function activitiesMilestones(
  sessions: readonly SessionEvidence[],
  scope: { tenantId: string; organizationId: string },
  keys: readonly ClubMilestoneKey[],
  now: Date,
): ClubMilestones {
  const held = sessions.filter(
    (row) => row.hasAttendance && row.status !== 'cancelled' && new Date(row.startAt).getTime() <= now.getTime(),
  )
  return clubMilestonesOf('activities', keys, {
    first_session_with_attendance: earliestInScope(held, scope, (row) => row.startAt),
  })
}
