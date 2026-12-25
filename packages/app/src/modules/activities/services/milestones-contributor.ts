// `clubMilestones.activities` (#1950): the `first_session_with_attendance` milestone, the start of the club's earliest
// session (not cancelled, started by now) that has attendance rows, deleted sessions and rows included, read in the
// club's scope. Only the instant leaves; the rule is in `lib/milestones.ts`.
import type { EntityManager } from '@mikro-orm/postgresql'
import { asksFor, type ClubMilestonesContributor } from '@vereino/core'
import { earliestSessionWithAttendance } from '../data/queries'
import { activitiesMilestones } from '../lib/milestones'

export const activitiesMilestonesContributor: ClubMilestonesContributor<EntityManager> = {
  async earliest(em, scope, keys) {
    if (!asksFor(keys, 'first_session_with_attendance')) return {}
    const now = new Date()
    const sessions = await earliestSessionWithAttendance(em, scope, now)
    return activitiesMilestones(
      sessions.map((row) => ({ ...row, hasAttendance: true })),
      scope,
      keys,
      now,
    )
  },
}
