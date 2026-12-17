// `groups.activeParticipantCounts` (#1700, D-067 PC-2): a count-only read for any module that resolves it with
// `hasRegistration` — per requested group, the number of distinct people with a `participant` membership active on a
// date (`lib/participant-counts.ts`). Reads in the scope the caller passes, which must be its trusted scope; a group of
// another club, or a deleted one, counts 0. Only integers leave `groups`: no person id, no name.
import type { EntityManager } from '@mikro-orm/postgresql'
import { isCalendarDate, type CalendarDate } from '@vereino/core'
import { Group, GroupMembership } from '../data/entities'
import { participantCountsByGroup } from '../lib/participant-counts'

/** The DI token a consumer resolves. */
export const GROUPS_ACTIVE_PARTICIPANT_COUNTS = 'groups.activeParticipantCounts'

export type ActiveParticipantCountsScope = { tenantId: string; organizationId: string }

export type ActiveParticipantCounts = {
  /** Every requested group id once, with its count of active participants on `onDate` (`YYYY-MM-DD`). */
  activeParticipantCounts(
    scope: ActiveParticipantCountsScope,
    groupIds: readonly string[],
    onDate: CalendarDate,
  ): Promise<Record<string, number>>
}

export function createActiveParticipantCounts(getEm: () => EntityManager): ActiveParticipantCounts {
  return {
    async activeParticipantCounts(scope, groupIds, onDate) {
      if (!isCalendarDate(onDate)) throw new Error('[internal] groups.activeParticipantCounts needs a YYYY-MM-DD date')
      const ids = [...new Set(groupIds)]
      if (ids.length === 0) return {}
      const trusted = { tenantId: scope.tenantId, organizationId: scope.organizationId }
      const em = getEm().fork()
      const groups = await em.find(Group, { ...trusted, id: { $in: ids }, deletedAt: null }, { fields: ['id'] })
      const live = new Set(groups.map((group) => group.id))
      const memberships =
        live.size === 0
          ? []
          : await em.find(
              GroupMembership,
              {
                ...trusted,
                groupId: { $in: [...live] },
                deletedAt: null,
                role: 'participant',
                validFrom: { $lte: onDate },
                $or: [{ validTo: null }, { validTo: { $gte: onDate } }],
              },
              { fields: ['id', 'groupId', 'personId', 'role', 'validFrom', 'validTo'] },
            )
      return participantCountsByGroup(
        ids,
        memberships.map((row) => ({
          groupId: row.groupId,
          personId: row.personId,
          role: row.role,
          validFrom: row.validFrom,
          validTo: row.validTo ?? null,
        })),
        live,
        onDate,
      )
    },
  }
}
