// `groups.activeParticipantCounts` (#1700, D-067 PC-2): a count-only read for any module that resolves it with
// `hasRegistration` — per requested group, the number of distinct people with a `participant` membership active on a
// date (`lib/participant-counts.ts`). Reads in the scope the caller passes, which must be its trusted scope; a group of
// another club, or a deleted one, counts 0. Only integers leave `groups`: no person id, no name.
import type { EntityManager } from '@mikro-orm/postgresql'
import { isCalendarDate, type CalendarDate } from '@vereino/core'
import { Group, GroupMembership } from '../data/entities'
import { activeParticipantIdsByGroup } from '../lib/participant-counts'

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

/**
 * The distinct person ids of the active participants of each requested group on `onDate`, read in `scope` (the caller's
 * trusted scope) with a fork of `em`. Shared by the counts (PC-2) and the names (PC-7); no id leaves `groups`.
 */
export async function loadActiveParticipantIds(
  em: EntityManager,
  scope: ActiveParticipantCountsScope,
  groupIds: readonly string[],
  onDate: CalendarDate,
): Promise<Map<string, Set<string>>> {
  const ids = [...new Set(groupIds)]
  if (ids.length === 0) return new Map()
  const trusted = { tenantId: scope.tenantId, organizationId: scope.organizationId }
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
  return activeParticipantIdsByGroup(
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
}

export function createActiveParticipantCounts(getEm: () => EntityManager): ActiveParticipantCounts {
  return {
    async activeParticipantCounts(scope, groupIds, onDate) {
      if (!isCalendarDate(onDate)) throw new Error('[internal] groups.activeParticipantCounts needs a YYYY-MM-DD date')
      const people = await loadActiveParticipantIds(getEm().fork(), scope, groupIds, onDate)
      return Object.fromEntries([...people].map(([id, persons]) => [id, persons.size]))
    },
  }
}
