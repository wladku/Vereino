// `trainingOutlinePresence` (SZSP copy view spec DD-SZ13, REQ-SZ10; #1023): which sessions have an outline — their
// own copy (`occurrence_id`) or their series' outline (`activity_id`) — for the outline reminder of the hourly SZSP
// deadline job in `activities`, which resolves the token with `hasRegistration` (without `training` the reminder is
// off). Read only, in the caller's tenant and organization; ids in, ids out — no outline content leaves the module.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { TrainingOutlinePresence } from '../../activities/services/szsp-outline-reminders'
import { Outline } from '../data/entities'

/** The token `activities` reads (`TRAINING_OUTLINE_PRESENCE` in `activities/services/szsp-outline-reminders.ts`). */
export const TRAINING_OUTLINE_PRESENCE = 'trainingOutlinePresence'

export function createOutlinePresence(container: AwilixContainer): TrainingOutlinePresence {
  return {
    async withOutline(scope, sessions) {
      if (sessions.length === 0) return new Set()
      const occurrenceIds = [...new Set(sessions.map((session) => session.occurrenceId))]
      const activityIds = [...new Set(sessions.map((session) => session.activityId))]
      const em = container.resolve<EntityManager>('em').fork()
      const rows = await em.find(
        Outline,
        {
          ...scope,
          deletedAt: null,
          $or: [{ occurrenceId: { $in: occurrenceIds } }, { occurrenceId: null, activityId: { $in: activityIds } }],
        },
        { fields: ['id', 'occurrenceId', 'activityId'] },
      )
      const sessionsWithOwn = new Set(rows.flatMap((row) => (row.occurrenceId ? [row.occurrenceId] : [])))
      const seriesWithOutline = new Set(
        rows.flatMap((row) => (!row.occurrenceId && row.activityId ? [row.activityId] : [])),
      )
      return new Set(
        sessions
          .filter((session) => sessionsWithOwn.has(session.occurrenceId) || seriesWithOutline.has(session.activityId))
          .map((session) => session.occurrenceId),
      )
    },
  }
}
